import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { setImmediate as flush, setTimeout as wait } from 'node:timers/promises';
import { Client } from 'ssh2';
import { apply } from '../index.js';

const key = Buffer.from('mock host');
const hostFingerprint = 'SHA256:' + createHash('sha256').update(key).digest('base64').slice(0, -1);
function setup(t, overrides = {}) {
    const tools = {}, routes = {}, clients = [], commands = [], records = new Map();
    const server = { name: 'test', host: 'mock.invalid', username: 'user', hostFingerprint, ...overrides };
    const dispose = apply({
        tools: { register(tool) { tools[tool.name] = tool; return () => {}; } },
        connection: { fetch: { register(route) { routes[route.path] = route; return () => {}; } } },
        credentials: {
            describeRecord: async id => ({ configured: records.has(id) }),
            readRecord: async id => records.get(id),
            modifyRecord: async (id, fn) => records.set(id, await fn(records.get(id))).get(id),
        },
    }, { servers: [server], idleTimeoutMs: 1000, maxOutputChars: 1024 });
    t.after(dispose);
    t.mock.method(Client.prototype, 'connect', function(options) {
        clients.push(this);
        this.options = options;
        this.destroy = () => { this.destroyed = true; };
        this.exec = (command, callback) => commands.push(callback);
    });
    async function rpc(action, payload) {
        const method = 'dsh-ssh/' + action;
        const response = await routes['/api/' + method].fetch({
            json: async () => ({ type: 'client-request', rpcId: '1', method, payload }),
        });
        return (await response.json()).result;
    }
    const status = async () => (await rpc('status')).value.servers[0];
    const save = async (password = 'first', target) => rpc('password', { server: 'test', target: target ?? (await status()).target, password });
    const run = (signal = new AbortController().signal, timeoutMs = 5000) =>
        tools.ssh_exec.execute({ server: 'test', command: 'mock', timeoutMs }, { signal });
    return { rpc, clients, commands, records, status, save, run, dispose };
}
function channel(callback) {
    const stream = new EventEmitter();
    stream.stderr = new EventEmitter();
    stream.close = () => { stream.closed = true; };
    callback(null, stream);
    return stream;
}

test('missing fingerprint blocks execution and password storage', async t => {
    const h = setup(t, { hostFingerprint: '' });
    assert.equal((await h.save()).ok, false);
    await assert.rejects(h.run(), /hostFingerprint/);
    assert.equal(h.clients.length, 0);
});
test('reject wrong host key, ignore legacy password and stale panel', async t => {
    const h = setup(t);
    h.records.set('@local/dsh-ssh/test', { payload: { password: 'legacy' } });
    await assert.rejects(h.run(), /No password/);
    assert.equal((await h.save('old', 'stale')).ok, false);
    await h.save();
    const result = h.run();
    await flush();
    const client = h.clients[0];
    assert.equal(client.options.hostVerifier(key), true);
    assert.equal(client.options.hostVerifier(Buffer.from('different')), false);
    client.emit('error', new Error('handshake failed'));
    await assert.rejects(result, /fingerprint mismatch/);
    assert.equal(h.commands.length, 0);
});
test('abort before or during shared connection does not dispatch cancelled calls', async t => {
    const h = setup(t);
    await h.save();
    await assert.rejects(h.run(AbortSignal.abort()), /aborted/);
    const controller = new AbortController();
    const first = h.run(controller.signal), second = h.run();
    await flush();
    controller.abort();
    await assert.rejects(first, /aborted/);
    assert.equal(h.clients.length, 1);
    h.clients[0].emit('ready');
    assert.equal(h.commands.length, 1);
    const stream = channel(h.commands[0]);
    const bytes = Buffer.from('中文');
    stream.emit('data', bytes.subarray(0, 2));
    stream.emit('data', bytes.subarray(2));
    stream.stderr.emit('data', Buffer.from('x'.repeat(1023) + '😀'));
    stream.emit('close', 0);
    const result = await second;
    assert.equal(result.stdout.text, '中文');
    assert.ok((await h.status()).lastUsed > 0);
    assert.deepEqual(result.stderr, { text: 'x'.repeat(1023), truncated: true });
});
test('timeout includes handshake and closes late or unresponsive channels', async t => {
    const h = setup(t);
    await h.save();
    const late = h.run(undefined, 1000), active = h.run(undefined, 1000);
    await flush();
    h.clients[0].emit('ready');
    const stream = channel(h.commands[1]);
    stream.emit('data', Buffer.from('partial'));
    assert.equal((await late).timedOut, true);
    assert.equal(channel(h.commands[0]).closed, true);
    const result = await active;
    assert.equal(result.timedOut, true);
    assert.equal(result.stdout.text, 'partial');
    assert.equal(stream.closed, true);
    await h.save('replacement');
    assert.equal((await h.run(undefined, 1000)).timedOut, true);
    assert.equal(h.clients[1].destroyed, true);
});
test('rotation drains active connection and old close cannot evict replacement', async t => {
    const h = setup(t);
    await h.save();
    const first = h.run();
    await flush();
    h.clients[0].emit('ready');
    const stream = channel(h.commands[0]);
    await h.save('replacement');
    const second = h.run();
    await flush();
    assert.equal(h.clients[1].options.password, 'replacement');
    h.clients[1].emit('ready');
    stream.emit('close', 0);
    await first;
    assert.equal(h.clients[0].destroyed, true);
    h.clients[0].emit('close');
    assert.equal((await h.status()).connected, true);
    channel(h.commands[1]).emit('close', 0);
    await second;
    await wait(1100);
    assert.equal(h.clients[1].destroyed, true);
    assert.equal((await h.status()).connected, false);
});
test('disposal prevents late ready from dispatching', async t => {
    const h = setup(t);
    await h.save();
    const pending = h.run();
    await flush();
    h.dispose();
    await assert.rejects(pending, /disposed/);
    h.clients[0].emit('ready');
    assert.equal(h.commands.length, 0);
});


test('organizing a server requires no connection, preserves credentials and rejects stale writes', async t => {
    const h = setup(t);
    const change = { action: 'organize', revision: 0, original: 'test', favorite: true, group: ' Group A ' };
    assert.equal((await h.rpc('manage', change)).ok, true);
    assert.equal((await h.status()).favorite, true);
    assert.equal((await h.status()).group, 'Group A');
    assert.equal((await h.rpc('manage', change)).error.message, 'STALE');
    await h.save('private');
    assert.equal((await h.status()).group, 'Group A');
    assert.equal((await h.rpc('manage', { ...change, revision: 2, group: '', favorite: false })).ok, true);
    const server = await h.status();
    assert.equal(server.group, '');
    assert.equal(server.favorite, false);
    assert.equal(server.passwordConfigured, true);
    assert.equal(server.password, undefined);
    assert.equal(h.clients.length, 0);
});

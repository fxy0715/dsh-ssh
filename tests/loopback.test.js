import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createHash } from 'node:crypto';
import ssh2 from 'ssh2';
import { apply } from '../index.js';

test('loopback SSH rejects a changed host key before authentication and reuses verified sessions', { timeout: 10000 }, async t => {
    const keys = ssh2.utils.generateKeyPairSync('ed25519');
    const publicKey = Buffer.from(keys.public.split(' ')[1], 'base64');
    const fingerprint = 'SHA256:' + createHash('sha256').update(publicKey).digest('base64').slice(0, -1);
    const passwords = [];
    const server = new ssh2.Server({ hostKeys: [keys.private] }, client => {
        client.on('error', error => {
            if (error.code !== 'ECONNRESET') t.diagnostic(error.message);
        });
        client.on('authentication', auth => {
            if (auth.method !== 'password') return auth.reject(['password']);
            passwords.push(auth.password);
            auth.accept();
        });
        client.on('ready', () => client.on('session', accept => {
            accept().on('exec', (open, reject, info) => {
                const stream = open();
                stream.write('回环测试 ' + info.command);
                stream.exit(0);
                stream.end();
            });
        }));
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => server.close());
    function runWith(hostFingerprint) {
        let exec;
        const dispose = apply({
            credentials: { readRecord: async id => id === 'dsh-ssh/servers' ? undefined : ({ payload: { password: 'test-only' } }) },
            tools: { register(tool) { if (tool.name === 'ssh_exec') exec = tool.execute; return () => {}; } },
            connection: { fetch: { register: () => () => {} } },
        }, { servers: [{ name: 'test', host: '127.0.0.1', port: server.address().port, username: 'local', hostFingerprint }] });
        t.after(dispose);
        return command => exec({ server: 'test', command, timeoutMs: 3000 }, { signal: new AbortController().signal });
    }
    await assert.rejects(runWith('SHA256:' + 'A'.repeat(43))('wrong'), /fingerprint mismatch/);
    assert.deepEqual(passwords, []);
    const run = runWith(fingerprint);
    assert.equal((await run('first')).stdout.text, '回环测试 first');
    assert.equal((await run('second')).exitCode, 0);
    assert.deepEqual(passwords, ['test-only']);
});


test('panel discovers without authentication, verifies separately, persists CRUD and rejects stale edits', { timeout: 12000 }, async t => {
    const keys = ssh2.utils.generateKeyPairSync('ed25519');
    const passwords = [];
    let commands = 0;
    const userKey = ssh2.utils.generateKeyPairSync('ed25519');
    const keyPath = join(tmpdir(), randomUUID() + '.test-key');
    await writeFile(keyPath, userKey.private, { flag: 'wx', mode: 0o600 });
    t.after(() => unlink(keyPath));
    const host = new ssh2.Server({ hostKeys: [keys.private] }, client => {
        client.on('error', error => {
            if (!['ECONNRESET', 'KEY_EXCHANGE_FAILED'].includes(error.message) && error.code !== 'ECONNRESET') t.diagnostic(error.message);
        });
        client.on('authentication', auth => {
            if (auth.method === 'publickey' && auth.key.data.equals(Buffer.from(userKey.public.split(' ')[1], 'base64'))) {
                return auth.accept();
            }
            if (auth.method !== 'password') return auth.reject(['password']);
            passwords.push(auth.password);
            if (auth.password === 'test-password') auth.accept();
            else auth.reject();
        });
        client.on('ready', () => client.on('session', reject => { commands++; reject(); }));
    });
    host.listen(0, '127.0.0.1');
    await once(host, 'listening');
    t.after(() => host.close());
    const server = { name: 'test', host: '127.0.0.1', port: host.address().port, username: 'local' };
    let record;
    function mount() {
        const routes = {}, tools = {};
        const dispose = apply({
            credentials: {
                readRecord: async id => id === 'dsh-ssh/servers' ? record : undefined,
                describeRecord: async () => ({ configured: false }),
                modifyRecord: async (id, mutate) => {
                    assert.equal(id, 'dsh-ssh/servers');
                    const next = await mutate(record);
                    assert.equal(next.kind, 'grant');
                    record = JSON.parse(JSON.stringify(next));
                    return record;
                },
            },
            tools: { register(tool) { tools[tool.name] = tool; return () => {}; } },
            connection: { fetch: { register(route) { routes[route.path] = route; return () => {}; } } },
        }, { servers: [server] });
        t.after(dispose);
        async function rpc(name, payload) {
            const method = 'dsh-ssh/' + name;
            const response = await routes['/api/' + method].fetch({
                json: async () => ({ type: 'client-request', rpcId: '1', method, payload }),
            });
            return (await response.json()).result;
        }
        return { dispose, manage: p => rpc('manage', p), status: async () => (await rpc('status')).value,
            list: () => tools.ssh_list_servers.execute({}) };
    }
    const api = mount();
    const request = { action: 'test', original: 'test', revision: 0, server };
    const discovery = await api.manage(request);
    assert.match(discovery.value.fingerprint, /^SHA256:/);
    assert.deepEqual(passwords, []);
    const confirmed = { ...server, hostFingerprint: discovery.value.fingerprint };
    const login = { ...request, server: confirmed, password: 'test-password' };
    assert.equal((await api.manage({ ...login, password: 'wrong' })).ok, false);
    assert.equal((await api.manage(login)).ok, true);
    assert.equal(record, undefined);
    assert.equal((await api.manage({ ...login, action: 'save' })).value.saved, true);
    assert.equal(commands, 0);
    assert.deepEqual(passwords, ['wrong', 'test-password', 'test-password']);
    assert.equal((await api.manage(login)).error.message, 'STALE');
    api.dispose();
    const restored = mount();
    const status = await restored.status();
    assert.equal(status.servers.length, 1);
    assert.equal(status.servers[0].passwordConfigured, true);
    assert.ok(!JSON.stringify(status).includes('test-password'));
    assert.ok(!JSON.stringify(await restored.list()).includes('test-password'));
    const change = { ...request, action: 'save', revision: 1, server: { ...confirmed, name: 'renamed' } };
    assert.equal((await restored.manage({ ...change, server: { ...confirmed, hostFingerprint: 'SHA256:' + 'A'.repeat(43) } })).error.message, 'HOST_KEY_CHANGED');
    assert.equal((await restored.manage(change)).ok, true);
    assert.equal((await restored.list()).servers[0].name, 'renamed');
    assert.equal((await restored.manage({ action: 'delete', original: 'renamed', revision: 2 })).ok, true);
    assert.deepEqual((await mount().status()).servers, []);
    assert.ok(!JSON.stringify(record).includes('test-password'));
    assert.equal((await restored.manage({ ...login, original: undefined, revision: 3, action: 'save' })).ok, true);
    assert.equal((await restored.list()).servers[0].name, 'test');
    const next = { ...server, name: 'second', username: 'other' };
    const probe = await restored.manage({ action: 'test', server: next, revision: 4 });
    assert.equal(probe.value.fingerprint, confirmed.hostFingerprint);
    const second = { ...next, hostFingerprint: probe.value.fingerprint };
    const create = { action: 'save', server: second, revision: 4 };
    assert.equal((await restored.manage(create)).error.message, 'PASSWORD_REQUIRED');
    assert.equal((await restored.manage({ ...create, password: 'test-password' })).ok, true);
    assert.equal((await restored.list()).servers.length, 2);
    const privateAccount = { ...confirmed, name: 'private', authType: 'privateKey', privateKeyPath: keyPath };
    const keyLogin = await restored.manage({ action: 'save', revision: 5, server: privateAccount });
    assert.equal(keyLogin.ok, true, keyLogin.error?.message);
    assert.ok(!JSON.stringify(record).includes('BEGIN OPENSSH'));
    assert.ok(!(await restored.list()).servers.some(entry => entry.privateKeyPath));
    assert.equal(commands, 0);
});

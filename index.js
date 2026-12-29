"use strict";
// The panel manages profile-local overrides. Agent tools only see public summaries.
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { StringDecoder } from 'node:string_decoder';
import z from '@deepseek-ai/schemastery';
import { Client } from 'ssh2';
import { defineTool } from '@deepseek-ai/dsh-tools';

const FLEET_KEY = 'dsh-ssh/servers';
const OWNER = '@local/dsh-ssh';
const CLAMP = (value, min, max) => Math.min(Math.max(value, min), max);
function recordKey(server) {
    const identity = JSON.stringify([server.name, server.host, server.port, server.username, server.hostFingerprint]);
    return OWNER + '/v2-' + createHash('sha256').update(identity).digest('hex');
}

function fingerprintOf(key) {
    return 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=$/, '');
}

function captureOutput(limit) {
    const decoder = new StringDecoder('utf8');
    let text = '';
    let truncated = false;
    function append(chunk) {
        if (truncated) return;
        text += chunk;
        if (text.length > limit) {
            text = text.slice(0, limit).replace(/[\uD800-\uDBFF]$/, '');
            truncated = true;
        }
    }
    return {
        write(chunk) { if (!truncated) append(decoder.write(chunk)); },
        result() {
            append(decoder.end());
            return { text, truncated };
        },
    };
}

/** Runtime configuration schema for the SSH plugin. */
export const Config = z.object({
    servers: z.array(z.object({
        name: z.string().required(),
        host: z.string().required(),
        hostFingerprint: z.string(),
        port: z.number().default(22),
        username: z.string().required(),
        authType: z.string().default('password'),
        privateKeyPath: z.string(),
        passphraseKey: z.string(),
        readyTimeoutMs: z.number().default(15000),
    })).default([]),
    idleTimeoutMs: z.number().default(300000),
    commandTimeoutMs: z.number().default(30000),
    maxOutputChars: z.number().default(65536),
});

export const inject = ['tools', 'credentials', 'connection'];

export function apply(ctx, config = {}) {
    // ---- validate + normalize the configured fleet ------------------------
    const rawServers = Array.isArray(config?.servers) ? config.servers : [];
    function normalize(server) {
        if (!server || typeof server !== 'object') throw new Error('dsh-ssh: every entry of servers must be an object.');
        const serverName = typeof server.name === 'string' ? server.name.trim() : '';
        if (!serverName) throw new Error('dsh-ssh: every server needs a non-empty `name`.');
        if (typeof server.host !== 'string' || !server.host.trim()) throw new Error(`dsh-ssh: server "${serverName}" needs a non-empty \`host\`.`);
        if (typeof server.username !== 'string' || !server.username.trim()) throw new Error(`dsh-ssh: server "${serverName}" needs a non-empty \`username\`.`);
        const authType = server.authType === undefined ? 'password' : server.authType;
        if (authType !== 'password' && authType !== 'privateKey') throw new Error(`dsh-ssh: server "${serverName}" authType must be "password" or "privateKey", got ${JSON.stringify(authType)}.`);
        if (authType === 'privateKey' && (typeof server.privateKeyPath !== 'string' || !server.privateKeyPath.trim())) {
            throw new Error(`dsh-ssh: server "${serverName}" uses privateKey auth but has no \`privateKeyPath\`.`);
        }
        if (server.hostFingerprint != null && typeof server.hostFingerprint !== 'string') {
            throw new Error('Invalid SSH hostFingerprint for ' + serverName);
        }
        const hostFingerprint = server.hostFingerprint?.trim() || '';
        if (hostFingerprint && !/^SHA256:[A-Za-z0-9+/]{43}$/.test(hostFingerprint)) {
            throw new Error('Invalid OpenSSH SHA256 hostFingerprint for ' + serverName);
        }
        const port = server.port ?? 22;
        if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid SSH port for ' + serverName);
        return {
            hostFingerprint,
            name: serverName,
            host: server.host.trim(),
            port,
            username: server.username.trim(),
            authType,
            privateKeyPath: typeof server.privateKeyPath === 'string' ? server.privateKeyPath.trim() : undefined,
            passphraseKey: typeof server.passphraseKey === 'string' && server.passphraseKey.trim() ? server.passphraseKey.trim() : undefined,
            readyTimeoutMs: CLAMP(Number.isFinite(server.readyTimeoutMs) ? server.readyTimeoutMs : 15000, 3000, 60000),
        };
    }
    const configured = rawServers.map(normalize);
    function unpack(record) {
        const data = record?.payload ?? { revision: 0, entries: [], hidden: [] };
        if (!Number.isSafeInteger(data.revision) || !Array.isArray(data.entries) || !Array.isArray(data.hidden)) {
            throw new Error('Invalid SSH server store');
        }
        const servers = configured.filter(server => !data.hidden.includes(server.name));
        for (const entry of data.entries) {
            const server = normalize(entry);
            if (server.authType === 'password' && entry.password) server.password = entry.password;
            server.managed = true;
            servers.push(server);
        }
        if (new Set(servers.map(server => server.name)).size !== servers.length) throw new Error('Duplicate SSH server name');
        return { ...data, servers };
    }
    // Per-session activity is separate from configuration and never stores commands.
    const activity = new Map();
    let fleet;
    async function loadFleet() {
        if (!fleet) {
            const record = await ctx.credentials.readRecord(FLEET_KEY);
            fleet ??= unpack(record);
        }
        return fleet;
    }
    const idleTimeoutMs = CLAMP(Number.isFinite(config?.idleTimeoutMs) ? config.idleTimeoutMs : 300000, 1000, 86400000);
    const commandTimeoutMs = CLAMP(Number.isFinite(config?.commandTimeoutMs) ? config.commandTimeoutMs : 30000, 1000, 300000);
    const maxOutputChars = CLAMP(Number.isFinite(config?.maxOutputChars) ? config.maxOutputChars : 65536, 1024, 1048576);
    const serverByName = (serverName) => {
        const { servers } = fleet;
        const server = servers.find((entry) => entry.name === serverName);
        if (!server) {
            const available = servers.length === 0 ? 'no SSH servers are configured' : `available: ${servers.map((entry) => entry.name).join(', ')}`;
            throw new Error(`Unknown SSH server ${JSON.stringify(serverName)} (${available}).`);
        }
        return server;
    };

    // ---- SSH connection pool ----------------------------------------------
    const pool = new Map();
    const sessions = new Set(); // Includes connections draining after a password change.

    /** Resolve the secret for one server; never logs or embeds the value. */
    async function secretFor(server) {
        if (server.authType === 'password') {
            if (server.password) return { password: server.password };
            let record;
            try {
                if (!server.managed) record = await ctx.credentials.readRecord(recordKey(server));
            } catch (error) {
                throw new Error(`Could not read the credential record for server "${server.name}": ${error.message}`);
            }
            const password = record && record.payload && typeof record.payload.password === 'string' ? record.payload.password : undefined;
            if (!password) {
                throw new Error(`No password is stored for server "${server.name}". Ask the user to set it in the SSH sidebar, or switch this server to privateKey auth in the plugin configuration.`);
            }
            return { password };
        }
        if (!server.privateKeyPath) throw new Error(`Server "${server.name}" uses privateKey auth but no privateKeyPath is configured.`);
        let privateKey;
        try {
            if (/^[\\/]{2}/.test(server.privateKeyPath)) throw new Error('Use a local SSH private key file');
            const info = await stat(server.privateKeyPath);
            if (!info.isFile() || info.size > 1024 * 1024) throw new Error('Invalid SSH private key file');
            privateKey = await readFile(server.privateKeyPath, 'utf8');
        } catch (error) {
            throw new Error(`Could not read privateKeyPath for server "${server.name}": ${error.message}`);
        }
        let passphrase;
        if (server.passphraseKey) {
            try {
                const hit = await ctx.credentials.resolve(server.passphraseKey);
                passphrase = hit && typeof hit.value === 'string' ? hit.value : undefined;
            } catch {
                passphrase = undefined;
            }
        }
        return { privateKey, passphrase };
    }

    function retire(session, error) {
        if (!sessions.delete(session)) return;
        const { server, conn, calls } = session;
        if (pool.get(server.name) === session) pool.delete(server.name);
        clearTimeout(session.idle);
        for (const call of calls) call.fail(error);
        conn.destroy();
    }

    function release(session, call) {
        session.calls.delete(call);
        if (session.calls.size || !sessions.has(session)) return;
        if (!session.ready || pool.get(session.server.name) !== session) {
            retire(session);
            return;
        }
        session.idle = setTimeout(() => retire(session), idleTimeoutMs);
        session.idle.unref();
    }

    async function connect(session) {
        const { server, conn } = session;
        const secret = await secretFor(server);
        if (!sessions.has(session)) return;
        let mismatch = false;
        conn.on('error', error => retire(session, mismatch
            ? new Error('SSH host fingerprint mismatch for ' + server.name + '. Verify the host key with the administrator.')
            : error));
        conn.on('close', () => retire(session, new Error('SSH connection closed: ' + server.name)));
        conn.once('ready', () => {
            if (!sessions.has(session)) return;
            session.ready = true;
            for (const call of session.calls) call.start();
        });
        conn.connect({
            host: server.host,
            port: server.port,
            username: server.username,
            readyTimeout: server.readyTimeoutMs,
            hostVerifier(key) {
                const fingerprint = fingerprintOf(key);
                mismatch = fingerprint !== server.hostFingerprint;
                return !mismatch;
            },
            ...secret,
        });
    }

    function closeChannel(channel) {
        try {
            channel.close();
        } catch (error) {
            console.warn('[dsh-ssh] Failed to close SSH channel:', error.message);
        }
    }

    function execOn(server, command, timeoutMs, signal) {
        return new Promise((resolve, reject) => {
            if (disposed) throw new Error('SSH plugin disposed');
            if (signal.aborted) throw new Error('tool call aborted: ssh_exec');
            if (!server.hostFingerprint) throw new Error('Configure a trusted SHA256 hostFingerprint for ' + server.name + ' before connecting.');

            let session = pool.get(server.name);
            if (!session) {
                session = { server, conn: new Client(), calls: new Set(), ready: false };
                pool.set(server.name, session);
                sessions.add(session);
                connect(session).catch(error => retire(session, error));
            }
            clearTimeout(session.idle);
            const stdout = captureOutput(maxOutputChars);
            const stderr = captureOutput(maxOutputChars);
            let stream;
            let opening = false;
            let settled = false;
            function finish(error, timedOut = false, code, closeSignal) {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                signal.removeEventListener('abort', onAbort);
                // A pending exec callback has no channel handle yet. Drain this
                // connection so a stuck open cannot be reused indefinitely.
                if (opening && pool.get(server.name) === session) pool.delete(server.name);
                release(session, call);
                if (error) reject(error);
                else resolve({
                    exitCode: typeof code === 'number' ? code : null,
                    signal: typeof closeSignal === 'string' ? closeSignal : null,
                    timedOut,
                    stdout: stdout.result(),
                    stderr: stderr.result(),
                });
                if (stream && (error || timedOut)) closeChannel(stream);
            }
            function onAbort() {
                finish(new Error('tool call aborted: ssh_exec'));
            }
            function start() {
                if (settled || signal.aborted) return onAbort();
                try {
                    opening = true;
                    session.conn.exec(command, (error, channel) => {
                        opening = false;
                        if (error) return finish(error);
                        channel.on('error', err => finish(err));
                        if (settled) return closeChannel(channel);
                        stream = channel;
                        channel.on('data', stdout.write);
                        channel.stderr.on('data', stderr.write);
                        channel.on('close', (code, sig) => finish(null, false, code, sig));
                    });
                } catch (error) {
                    finish(error);
                }
            }
            const call = { start, fail: error => finish(error) };
            session.calls.add(call);
            signal.addEventListener('abort', onAbort);
            const timer = setTimeout(() => finish(null, true), timeoutMs);
            if (session.ready) start();
        });
    }

    function renderExecResult(value) {
        const lines = [];
        const status = [];
        if (value.timedOut) status.push('timed out, remote process may still be running');
        if (value.aborted) status.push('aborted');
        lines.push(`[${value.server}] exit ${value.exitCode === null ? 'null' : value.exitCode}${value.signal ? ` (signal ${value.signal})` : ''}${status.length > 0 ? ` · ${status.join(', ')}` : ''} · ${(Math.round(value.durationMs / 100) / 10)}s`);
        lines.push(`$ ${value.command}`);
        if (value.stdout.text) lines.push(value.stdout.text.replace(/\n+$/, ''));
        if (value.stderr.text) lines.push(`[stderr]\n${value.stderr.text.replace(/\n+$/, '')}`);
        if (value.stdout.truncated || value.stderr.truncated) lines.push('[output truncated]');
        if (value.exitCode === null && !value.timedOut) lines.push('[no exit code: the connection may have dropped]');
        return lines.join('\n');
    }

    async function summaries(forPanel = false) {
        const { servers, revision, labels = [] } = await loadFleet();
        const byName = new Map(labels.map(row => [row.name, row]));
        const list = [];
        for (const server of servers) {
            let passwordConfigured = Boolean(server.password);
            if (!server.managed && server.authType === 'password' && server.hostFingerprint) {
                const info = await ctx.credentials.describeRecord(recordKey(server));
                passwordConfigured = info?.configured === true;
            }
            list.push({
                ...(forPanel ? {
                    ...activity.get(recordKey(server)),
                    group: byName.get(server.name)?.group || '',
                    favorite: !!byName.get(server.name)?.favorite,
                    target: recordKey(server), hostFingerprint: server.hostFingerprint,
                    privateKeyPath: server.privateKeyPath, readyTimeoutMs: server.readyTimeoutMs,
                } : {}),
                name: server.name,
                host: server.host,
                port: server.port,
                username: server.username,
                authType: server.authType,
                connected: pool.get(server.name)?.ready === true,
                fingerprintConfigured: Boolean(server.hostFingerprint),
                passwordConfigured,
            });
        }
        return forPanel ? { servers: list, revision } : { servers: list };
    }

    // ---- agent tools --------------------------------------------------------
    const listTool = defineTool({
        name: 'ssh_list_servers',
        description: 'List the SSH servers configured for this Harness. Each entry carries the exact server name to pass to ssh_exec, its host, username, authentication type, and whether a password is already stored. Call this before the first ssh_exec of a conversation so the server name is exact.',
        parameters: {},
        isConcurrencySafe: true,
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    servers: {
                        type: 'array',
                        required: true,
                        items: {
                            type: 'object',
                            additionalProperties: false,
                            properties: {
                                name: { type: 'string', required: true },
                                host: { type: 'string', required: true },
                                port: { type: 'number', required: true },
                                username: { type: 'string', required: true },
                                authType: { type: 'string', required: true },
                                connected: { type: 'boolean', required: true },
                                fingerprintConfigured: { type: 'boolean', required: true },
                                passwordConfigured: { type: 'boolean', required: true },
                            },
                        },
                    },
                },
            },
            render: (args, value) => [{
                type: 'text',
                text: value.servers.length === 0
                    ? 'No SSH servers are configured. Add one in the SSH sidebar panel.'
                    : value.servers.map((server) => `${server.name} — ${server.username}@${server.host}:${server.port} · ${server.authType === 'password' ? (server.passwordConfigured ? 'password stored' : 'NO PASSWORD STORED') : 'private key'}${server.fingerprintConfigured ? '' : ' · HOST FINGERPRINT REQUIRED'}${server.connected ? ' · connected' : ''}`).join('\n'),
            }],
        },
        async execute() {
            return await summaries();
        },
    });

    const execTool = defineTool({
        name: 'ssh_exec',
        description: 'Execute a shell command on one of the configured SSH servers and return its stdout, stderr, and exit code. Pick the server name from ssh_list_servers. Each call is independent: there is no shared `cd` or environment between calls, so chain steps with && inside one command. Commands run for real on the server; confirm the scope with the user before destructive operations (restart, delete, overwrite). Long output is truncated.',
        parameters: {
            server: {
                type: 'string',
                required: true,
                description: 'Exact server name from ssh_list_servers.'
            },
            command: {
                type: 'string',
                required: true,
                description: 'The shell command to execute on the server.'
            },
            timeoutMs: {
                type: 'number',
                description: 'Optional timeout in milliseconds; default 30000, maximum 300000. Includes connection setup. On timeout the channel is closed, but the remote process may continue.'
            }
        },
        output: {
            schema: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    server: { type: 'string', required: true },
                    command: { type: 'string', required: true },
                    exitCode: { oneOf: [{ type: 'integer' }, { type: 'null' }], required: true },
                    signal: { oneOf: [{ type: 'string' }, { type: 'null' }], required: true },
                    timedOut: { type: 'boolean', required: true },
                    durationMs: { type: 'number', required: true },
                    stdout: {
                        type: 'object',
                        additionalProperties: false,
                        required: true,
                        properties: {
                            text: { type: 'string', required: true },
                            truncated: { type: 'boolean', required: true },
                        },
                    },
                    stderr: {
                        type: 'object',
                        additionalProperties: false,
                        required: true,
                        properties: {
                            text: { type: 'string', required: true },
                            truncated: { type: 'boolean', required: true },
                        },
                    },
                },
            },
            render: (args, value) => [{
                type: 'text',
                text: renderExecResult(value),
            }],
        },
        async execute(args, exec) {
            await loadFleet();
            const server = serverByName(args.server);
            const timeoutMs = CLAMP(Number.isFinite(args.timeoutMs) ? args.timeoutMs : commandTimeoutMs, 1000, 300000);
            const started = Date.now();
            const result = await execOn(server, args.command, timeoutMs, exec.signal);
            const id = recordKey(server);
            if (fleet.servers.some(item => recordKey(item) === id) && !result.timedOut) activity.set(id, { ...activity.get(id), lastUsed: Date.now() });
            return {
                server: server.name,
                command: args.command,
                ...result,
                durationMs: Date.now() - started,
            };
        },
    });

    const disposeList = ctx.tools.register(listTool);
    const disposeExec = ctx.tools.register(execTool);

    // ---- sidebar RPC routes (status + password storage) ---------------
    const registerRpc = (method, handler) => ctx.connection.fetch.register({
        path: '/api/' + method,
        methods: ['POST'],
        requestBody: 'buffered',
        async fetch(input) {
            let envelope;
            try {
                envelope = await input.json();
            } catch {
                return new Response('Invalid JSON request.', { status: 400 });
            }
            if (envelope?.type !== 'client-request' || typeof envelope.rpcId !== 'string' || envelope.method !== method) {
                return new Response('Invalid SSH request.', { status: 400 });
            }
            try {
                const value = await handler(envelope.payload);
                return Response.json({ type: 'server-response', rpcId: envelope.rpcId, result: { ok: true, value } }, {
                    headers: { 'cache-control': 'no-store' },
                });
            } catch (error) {
                return Response.json({ type: 'server-response', rpcId: envelope.rpcId, result: { ok: false, error: { message: String(error?.message || error) } } }, {
                    headers: { 'cache-control': 'no-store' },
                });
            }
        },
    });

    // The discovery handshake always rejects the key before user authentication.
    const probes = new Set();
    function handshake(server, secret) {
        const started = Date.now();
        return new Promise((resolve, reject) => {
            const client = new Client();
            let observed;
            function done(error) {
                if (!probes.delete(done)) return;
                clearTimeout(timer);
                client.destroy();
                if (observed && !server.hostFingerprint) return resolve({ fingerprint: observed });
                if (observed && observed !== server.hostFingerprint) return reject(new Error('HOST_KEY_CHANGED'));
                if (error) return reject(error);
                if (!observed) return reject(new Error('Missing SSH host key'));
                resolve({ durationMs: Date.now() - started });
            }
            probes.add(done);
            const timer = setTimeout(() => done(new Error('SSH timeout')), server.readyTimeoutMs);
            client.on('error', done);
            client.once('close', () => done(new Error('SSH connection closed')));
            client.once('ready', () => done());
            try {
                client.connect({
                    host: server.host, port: server.port, username: server.username,
                    readyTimeout: server.readyTimeoutMs, ...secret,
                    hostVerifier(key) {
                        observed = fingerprintOf(key);
                        return observed === server.hostFingerprint;
                    },
                });
            } catch (error) {
                done(error);
            }
        });
    }

    async function organize(original, revision, payload) {
        const { favorite, group } = payload;
        if (typeof favorite !== 'boolean' || typeof group !== 'string' || group.trim().length > 40) throw new Error('Invalid group');
        const record = await ctx.credentials.modifyRecord(FLEET_KEY, async current => {
            const previous = unpack(current);
            if (disposed || revision !== previous.revision) throw new Error('STALE');
            const labels = (previous.labels || []).filter(row => row.name !== original.name);
            if (favorite || group.trim()) labels.push({ name: original.name, group: group.trim(), favorite });
            return { kind: 'grant', payload: { revision: revision + 1, entries: previous.entries, hidden: previous.hidden, labels } };
        });
        fleet = unpack(record);
        return { saved: true };
    }

    async function persist(original, server, revision) {
        const record = await ctx.credentials.modifyRecord(FLEET_KEY, async current => {
            const previous = unpack(current);
            if (disposed || revision !== previous.revision) throw new Error('STALE');
            const hidden = new Set(previous.hidden);
            if (original && configured.some(item => item.name === original.name)) hidden.add(original.name);
            const entries = previous.entries.filter(item => item.name !== original?.name);
            // The provider accepts JSON only. Omit optional fields that have no value.
            if (server) entries.push(Object.fromEntries(Object.entries(server).filter(([, value]) => value !== undefined)));
            const labels = (previous.labels || []).filter(row => server || row.name !== original?.name)
                .map(row => row.name === original?.name ? { ...row, name: server.name } : row);
            const next = { kind: 'grant', payload: { revision: revision + 1, hidden: [...hidden], entries, labels } };
            unpack(next);
            return next;
        });
        fleet = unpack(record);
        if (original && (!server || recordKey(original) !== recordKey(server))) activity.delete(recordKey(original));
        const session = original && pool.get(original.name);
        if (session) {
            pool.delete(original.name);
            if (!session.ready || !session.calls.size) retire(session, new Error('SSH server changed'));
        }
        return { saved: true };
    }

    async function manage(payload) {
        const { revision, servers } = await loadFleet();
        if (disposed || payload?.revision !== revision) throw new Error('STALE');
        const original = payload.original ? serverByName(payload.original) : null;
        if (payload.action === 'organize' && original) return organize(original, revision, payload);
        if (payload.action === 'delete' && original) return persist(original, null, revision);
        if (!['test', 'save'].includes(payload.action)) throw new Error('Invalid action');
        const server = normalize({ ...payload.server, passphraseKey: original?.passphraseKey });
        if (server.authType === 'password') {
            delete server.privateKeyPath;
            delete server.passphraseKey;
        }
        if (servers.some(item => item !== original && item.name === server.name)) throw new Error('DUPLICATE');
        const sameHost = original && original.host === server.host && original.port === server.port;
        const pinned = servers.find(item => item.host === server.host && item.port === server.port && item.hostFingerprint);
        const trusted = (sameHost && original.hostFingerprint) || pinned?.hostFingerprint;
        if (trusted && server.hostFingerprint && trusted !== server.hostFingerprint) throw new Error('HOST_KEY_CHANGED');
        if (!server.hostFingerprint) {
            const discovered = await handshake(server, {});
            if (trusted && discovered.fingerprint !== trusted) throw new Error('HOST_KEY_CHANGED');
            return discovered;
        }
        const unchanged = sameHost && original.username === server.username &&
            original.authType === server.authType && original.hostFingerprint === server.hostFingerprint;
        if (server.authType === 'password') {
            if (typeof payload.password === 'string' && payload.password) server.password = payload.password;
            else if (unchanged) server.password = (await secretFor(original)).password;
            else throw new Error('PASSWORD_REQUIRED');
        }
        const secret = await secretFor(server);
        if (disposed) throw new Error('SSH plugin disposed');
        const result = await handshake(server, secret);
        const id = recordKey(server);
        if (payload.action === 'test') {
            if (unchanged && fleet.revision === revision) activity.set(id, { ...activity.get(id), testMs: result.durationMs });
            return result;
        }
        await persist(original, server, revision);
        activity.set(id, { ...activity.get(id), testMs: result.durationMs });
        return { ...result, saved: true };
    }

    const disposeManage = registerRpc('dsh-ssh/manage', manage);
    const disposeStatus = registerRpc('dsh-ssh/status', () => summaries(true));
    const disposePassword = registerRpc('dsh-ssh/password', async (payload) => {
        const { revision } = await loadFleet();
        const serverName = typeof payload?.server === 'string' ? payload.server.trim() : '';
        const server = serverByName(serverName);
        if (server.authType !== 'password') throw new Error(`服务器 "${server.name}" 使用私钥认证，无需设置密码。`);
        if (typeof payload?.password !== 'string' || payload.password.length === 0) throw new Error('密码不能为空。');
        if (!server.hostFingerprint) throw new Error('请先配置可信的主机指纹 hostFingerprint。');
        if (payload.target !== recordKey(server)) throw new Error('服务器配置已变化，请刷新后重新输入密码。');
        const serverData = normalize(server);
        serverData.password = payload.password;
        await persist(server, serverData, revision);
        return { stored: true };
    });

    let disposed = false;
    return () => {
        if (disposed) return;
        disposed = true;
        for (const dispose of [disposeList, disposeExec, disposeStatus, disposePassword, disposeManage]) {
            try {
                dispose();
            } catch {
                // Keep disposing the remaining resources.
            }
        }
        for (const stop of probes) stop(new Error('SSH plugin disposed'));
        for (const session of sessions) retire(session, new Error('SSH plugin disposed'));
    };
}

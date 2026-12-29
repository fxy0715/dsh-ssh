"use strict";
// Keep declarations inside the loader factory. DSH may concatenate client modules.
window.__ModuleLoader__.load({
    id: '@local/dsh-ssh',
    factory(require) {
        const React = require('react');
        const NS = 'sshServers';
        const CHANNEL = '/api';
        const DICTS = {
            en: {
                all: 'All servers', recent: 'Recently used', star: 'Favorite', unstar: 'Unfavorite', favorites: 'Favorites',
                group: 'Group', groupHint: 'Group name (blank to remove)', more: 'More', apply: 'Apply', duplicate: 'Duplicate',
                copyHost: 'Copy host', copyUser: 'Copy user', copyCmd: 'Copy SSH command', copyError: 'Cannot copy safely.',
                used: 'Last used', tested: 'Test', updating: 'Updating…',
                title: 'SSH servers',
                open: 'SSH servers',
                close: 'Close',
                none: 'No servers configured',
                unavailable: 'SSH unavailable',
                loading: 'SSH …',
                ready: 'Ready',
                needsPassword: 'Set password',
                fingerprint: 'Verify host',
                add: 'Add server', edit: 'Edit', remove: 'Delete', search: 'Search by name, host or user',
                test: 'Test connection', name: 'Server name', host: 'Host', port: 'Port', user: 'Username',
                auth: 'Authentication', privateKey: 'Private key path on host', password: 'Password',
                keep: 'Leave blank to keep current password', testing: 'Connecting…', verified: 'Connection verified',
                trust: 'Trust and continue', first: 'Verify host identity', pin: 'Host fingerprint',
                compare: 'Compare this SHA256 fingerprint with your administrator before trusting it. No password has been sent to the server.',
                confirm: 'Remove this server and its panel credentials? The original YAML file will remain unchanged.',
                saved: 'Server saved', removed: 'Server deleted', empty: 'No matching servers',
                required: 'Enter a name, host, valid port, username and authentication details.',
                HOST_KEY_CHANGED: 'Host key changed. Connection blocked. Verify the server with your administrator.',
                STALE: 'Server list changed. Reopen the panel and try again.', DUPLICATE: 'Choose a different server name.',
                PASSWORD_REQUIRED: 'Enter the password for this account.', failed: 'Authentication failed. Check credentials.',
                refused: 'Connection refused. Check host and port.', timeout: 'Connection timed out.', dns: 'Host not found.',
                quick: 'Paste SSH command or type and press Enter', invalid: 'Use ssh user@host -p 22.',
                unsaved: 'Changes have not been saved.', copy: 'Copy', copied: 'Copied', back: 'Back',
                stored: 'Ready',
                keyReady: 'Private key',
                connected: 'Connected',
                passwordPlaceholder: 'Password',
                save: 'Save',
                cancel: 'Cancel',
            },
            zh: {
                all: '全部服务器', recent: '最近使用', star: '收藏', unstar: '取消收藏', favorites: '我的收藏',
                group: '分组', groupHint: '填写分组名称，留空移出分组', more: '更多', apply: '应用', duplicate: '复制配置',
                copyHost: '复制地址', copyUser: '复制用户名', copyCmd: '复制 SSH 命令', copyError: '无法安全复制，请手动复制。',
                used: '最近使用', tested: '测试耗时', updating: '正在更新…',
                title: 'SSH 服务器',
                open: 'SSH 服务器',
                close: '关闭',
                none: '未配置服务器',
                unavailable: 'SSH 不可用',
                loading: 'SSH …',
                ready: '已就绪',
                needsPassword: '设置密码',
                fingerprint: '待核实指纹',
                add: '添加服务器', edit: '编辑', remove: '删除', search: '搜索名称、主机或用户名',
                test: '测试连接', name: '服务器名称', host: '主机地址', port: '端口', user: '用户名',
                auth: '认证方式', privateKey: '宿主机上的私钥路径', password: '密码',
                keep: '留空保留原密码', testing: '正在连接…', verified: '连接成功',
                trust: '信任并继续', first: '核实主机身份', pin: '主机指纹',
                compare: '请与管理员提供的 SHA256 指纹核对，一致后再信任。尚未向服务器发送密码。',
                confirm: '确定删除这台服务器及面板保存的凭据？原 YAML 文件保持不变。',
                saved: '服务器已保存', removed: '服务器已删除', empty: '没有匹配的服务器',
                required: '请填写名称、地址、有效端口、用户名和认证信息。',
                HOST_KEY_CHANGED: '主机指纹已变化，连接已阻止。请先联系管理员核实服务器身份。',
                STALE: '服务器列表已更新，请重新打开面板。', DUPLICATE: '服务器名称已存在，请换一个名称。',
                PASSWORD_REQUIRED: '请输入该账号的密码。', failed: '认证失败，请检查用户名、密码或私钥。',
                refused: '连接被拒绝，请检查主机和端口。', timeout: '连接超时，请检查网络。', dns: '无法解析主机地址。',
                quick: '粘贴或输入后回车，如 ssh -p 22 user@host', invalid: '请使用 ssh user@host -p 22 格式。',
                unsaved: '尚未保存更改。', copy: '复制', copied: '已复制', back: '返回',
                stored: '已就绪',
                keyReady: '私钥认证',
                connected: '已连接',
                passwordPlaceholder: '密码',
                save: '保存',
                cancel: '取消',
            },
        };
        async function rpc(ctx, method, payload) {
            const result = await ctx.connection.rpc.call(CHANNEL, method, payload);
            if (!result.ok) throw new Error(result.error.message);
            return result.value;
        }
        function localeTag(ctx) {
            try {
                const snap = ctx.locale.getLocale();
                if (typeof snap === 'string')
                    return snap;
                if (snap && typeof snap === 'object') {
                    const record = snap;
                    if (typeof record.locale === 'string')
                        return record.locale;
                    if (typeof record.id === 'string')
                        return record.id;
                }
            }
            catch {
                // Fall through to the default tag.
            }
            return 'en';
        }
        function translate(ctx, tag, key) {
            try {
                const t = ctx.locale.bind(NS);
                const text = t(key);
                if (typeof text === 'string' && text)
                    return text;
            }
            catch {
                // Fall through to the bundled dictionaries.
            }
            const dict = tag && tag.indexOf('zh') === 0 ? DICTS.zh : DICTS.en;
            return dict[key];
        }
        function subscribeLocale(ctx, callback) {
            try {
                return ctx.locale.subscribe(callback);
            }
            catch {
                return () => { };
            }
        }
        // ---- shared open-state (factory-scoped, not module-scoped) ----------
        const panel = (() => {
            const listeners = new Set();
            let open = false;
            return {
                get open() {
                    return open;
                },
                toggle() {
                    open = !open;
                    for (const listener of listeners) listener(open);
                },
                set(next) {
                    if (open === next) return;
                    open = next;
                    for (const listener of listeners) listener(open);
                },
                subscribe(listener) {
                    listeners.add(listener);
                    return () => listeners.delete(listener);
                },
            };
        })();
        // ---- styles -----------------------------------------------------------
        const STYLE_ID = 'dsh-ssh-style';
        const CSS = [
            '.dsh-ssh-footer-btn{position:relative;display:inline-flex;align-items:center;justify-content:center;appearance:none;border:none;background:transparent;color:var(--dsw-alias-label-secondary,#8a8a8a);width:32px;height:32px;padding:0;margin:0;border-radius:8px;cursor:pointer;}',
            '.dsh-ssh-footer-btn[data-wide=true]{width:auto;padding:0 10px;gap:7px;font:inherit;font-size:13px;font-weight:500;}',
            '.dsh-ssh-footer-btn:hover{color:var(--dsw-alias-label-primary,#222);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,0.2));}',
            '.dsh-ssh-footer-btn:focus-visible{outline:1px solid var(--dsw-alias-brand-primary,#4da3e8);outline-offset:1px;}',
            '.dsh-ssh-footer-btn[data-open="true"]{color:var(--dsw-alias-brand-primary,#4da3e8);background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4da3e8) 12%,transparent);}',
            '.dsh-ssh-footer-badge{position:absolute;top:4px;right:4px;width:7px;height:7px;border-radius:50%;background:var(--dsw-alias-state-warn-primary,#b0700f);border:1px solid var(--dsw-alias-bg-overlay,#fff);}',
            // The wallpaper plugin can make all DSH surface aliases translucent.
            // Keep the dialog's foreground and opaque surfaces in the same palette.
            '.dsh-ssh-shade{position:fixed;inset:0;display:grid;place-items:center;background:rgba(12,20,36,.42);z-index:1000;pointer-events:auto;}',
            '.dsh-ssh-panel{color-scheme:light;--ssh-bg:#fff;--ssh-card:#f5f7fa;--ssh-input:#fff;--ssh-text:#17202e;--ssh-muted:#49586c;--ssh-placeholder:#657184;--ssh-line:#d9dfe8;--ssh-border:#a0abba;--ssh-hover:#e5ebf4;--ssh-info:#ebf2ff;--ssh-accent:#205ac4;--ssh-error:#ad3029;--ssh-error-bg:#ffedeb;--ssh-ok:#116446;--ssh-ok-bg:#dcf5ea;--ssh-warn:#854709;--ssh-warn-bg:#fff0d6;}',
            'body[data-ds-dark-theme] .dsh-ssh-panel{color-scheme:dark;--ssh-bg:#202329;--ssh-card:#292e37;--ssh-input:#171b22;--ssh-text:#f3f5fa;--ssh-muted:#c1cbd9;--ssh-placeholder:#a1aec1;--ssh-line:#414956;--ssh-border:#687588;--ssh-hover:#394351;--ssh-info:#253853;--ssh-accent:#9ac3ff;--ssh-error:#ffaba4;--ssh-error-bg:#492b30;--ssh-ok:#8ce5c2;--ssh-ok-bg:#163e34;--ssh-warn:#ffce87;--ssh-warn-bg:#49351e;}',
            '.dsh-ssh-shade .dsh-ssh-panel{position:relative;display:flex;flex-direction:column;box-sizing:border-box;width:460px;max-width:calc(100vw - 24px);max-height:min(730px,calc(100dvh - 32px));background:var(--ssh-bg);border:1px solid var(--ssh-line);border-radius:14px;box-shadow:0 14px 48px #0004,0 2px 8px #0002;color:var(--ssh-text);font:inherit;font-size:13px;line-height:1.5;text-shadow:none;}',
            '.dsh-ssh-panel-head{display:flex;align-items:center;gap:10px;padding:16px 18px;border-bottom:1px solid var(--ssh-line);}',
            '.dsh-ssh-head-glyph{width:32px;height:32px;border-radius:9px;background:var(--ssh-info);color:var(--ssh-accent);display:inline-flex;align-items:center;justify-content:center;flex:none;}',
            '.dsh-ssh-panel-title,.dsh-ssh-card-main{flex:1;min-width:0;display:flex;flex-direction:column;}',
            '.dsh-ssh-panel-title-text,.dsh-ssh-card-name,.dsh-ssh-card-host{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
            '.dsh-ssh-panel-title-text{font-size:15px;font-weight:600;line-height:1.3;}',
            '.dsh-ssh-close{appearance:none;border:none;background:transparent;color:var(--ssh-muted);width:28px;height:28px;display:inline-flex;align-items:center;justify-content:center;border-radius:7px;cursor:pointer;padding:0;margin:0;flex:none;}',
            '.dsh-ssh-panel-body{display:flex;flex-direction:column;gap:12px;min-height:0;padding:16px 18px;overflow-y:auto;}',
            '.dsh-ssh-panel .dsh-ssh-card{display:flex;flex-direction:column;gap:10px;padding:12px;border:1px solid var(--ssh-line);border-radius:11px;background:var(--ssh-card);color:var(--ssh-muted);}',
            '.dsh-ssh-card-top{display:flex;align-items:center;gap:9px;min-width:0;}',
            '.dsh-ssh-card-name,.dsh-ssh-card strong{color:var(--ssh-text);font-size:14px;font-weight:600;}',
            '.dsh-ssh-card-host{font-size:12px;line-height:1.5;font-variant-numeric:tabular-nums;}',
            '.dsh-ssh-pill{flex:none;padding:2px 9px;border-radius:999px;font-size:12px;white-space:nowrap;color:var(--ssh-muted);}',
            '.dsh-ssh-pill[data-state="ok"]{color:var(--ssh-ok);background:var(--ssh-ok-bg);}',
            '.dsh-ssh-pill[data-state="warn"]{color:var(--ssh-warn);background:var(--ssh-warn-bg);}',
            '.dsh-ssh-panel label{display:grid;gap:5px;min-width:0;color:var(--ssh-text);font-weight:500;}',
            '.dsh-ssh-fields{display:grid;grid-template-columns:minmax(0,1fr) 90px;gap:12px;}',
            '.dsh-ssh-panel .dsh-ssh-input{width:100%;min-width:0;min-height:36px;border:1px solid var(--ssh-border);border-radius:7px;background:var(--ssh-input);color:var(--ssh-text);caret-color:var(--ssh-text);font:inherit;font-weight:400;line-height:1.4;padding:8px 10px;box-sizing:border-box;}',
            '.dsh-ssh-panel .dsh-ssh-input::placeholder{color:var(--ssh-placeholder);opacity:1;}',
            '.dsh-ssh-panel .dsh-ssh-input option{color:var(--ssh-text);background:var(--ssh-input);}',
            '.dsh-ssh-panel :is(button,.dsh-ssh-input):focus-visible{outline:2px solid var(--ssh-accent);outline-offset:1px;}',
            '.dsh-ssh-panel .dsh-ssh-fav{padding:4px;font-size:20px;line-height:1;color:var(--ssh-muted);}',
            '.dsh-ssh-panel .dsh-ssh-fav[aria-pressed=true]{color:var(--ssh-warn);background:var(--ssh-warn-bg);}',
            '.dsh-ssh-meta{font-size:12px;overflow-wrap:anywhere;}',
            '.dsh-ssh-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
            '.dsh-ssh-tools .dsh-ssh-input{flex:1 1 135px;min-width:0;}',
            '.dsh-ssh-actions{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:5px;}',
            '.dsh-ssh-btn{appearance:none;border:none;background:transparent;color:var(--ssh-text);font:inherit;line-height:1.4;padding:7px 10px;margin:0;border-radius:7px;cursor:pointer;display:inline-flex;align-items:center;flex:none;}',
            '.dsh-ssh-close:hover,.dsh-ssh-btn:hover{background:var(--ssh-hover);color:var(--ssh-text);}',
            '.dsh-ssh-panel .dsh-ssh-danger{color:var(--ssh-error);}',
            '.dsh-ssh-panel .dsh-ssh-btn-primary{background:#245ecc;color:#fff;font-weight:600;}',
            '.dsh-ssh-panel .dsh-ssh-btn-primary:hover{background:#1b4fae;}',
            '.dsh-ssh-panel button:disabled{opacity:.65;cursor:wait;}',
            '.dsh-ssh-feedback,.dsh-ssh-key{padding:10px 12px;border-radius:9px;background:var(--ssh-info);overflow-wrap:anywhere;color:var(--ssh-text);}',
            '.dsh-ssh-feedback[data-error=true]{background:var(--ssh-error-bg);color:var(--ssh-error);}',
            '.dsh-ssh-key code{display:block;user-select:all;color:inherit;background:transparent;font-size:13px;line-height:1.65;}',
            '.dsh-ssh-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:26px 12px 22px;color:var(--ssh-muted);text-align:center;}',
            '.dsh-ssh-panel-foot{padding:9px 14px 11px;border-top:1px solid var(--ssh-line);}',
        ].join('\n');
        function registerStyles() {
            try {
                if (document.getElementById(STYLE_ID))
                    return () => { };
                const el = document.createElement('style');
                el.id = STYLE_ID;
                el.textContent = CSS;
                document.head.appendChild(el);
                return () => {
                    el.remove();
                };
            }
            catch {
                return () => { };
            }
        }
        // ---- icons ------------------------------------------------------------
        function ServerIcon(props) {
            return React.createElement('svg', {
                viewBox: '0 0 20 20', width: (props && props.size) || 18, height: (props && props.size) || 18, 'aria-hidden': true,
            }, React.createElement('rect', { x: 3, y: 3.5, width: 14, height: 5.5, rx: 1.6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }), React.createElement('rect', { x: 3, y: 11, width: 14, height: 5.5, rx: 1.6, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }), React.createElement('circle', { cx: 6.4, cy: 6.25, r: 1, fill: 'currentColor' }), React.createElement('circle', { cx: 6.4, cy: 13.75, r: 1, fill: 'currentColor' }), React.createElement('path', { d: 'M12.6 6.25h2.2M12.6 13.75h2.2', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' }));
        }
        function CloseIcon() {
            return React.createElement('svg', { viewBox: '0 0 12 12', width: 12, height: 12, 'aria-hidden': true }, React.createElement('path', { d: 'M3.2 3.2 8.8 8.8M8.8 3.2 3.2 8.8', stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round', fill: 'none' }));
        }
        // ---- footer toggle ------------------------------------------------------
        function FooterToggle(ctx, wide) {
            const [open, setOpen] = React.useState(panel.open);
            const [warn, setWarn] = React.useState(false);
            React.useEffect(() => {
                const unsubscribe = panel.subscribe(setOpen);
                let active = true;
                const check = async () => {
                    try {
                        const value = await ctx.connection.rpc.call(CHANNEL, 'dsh-ssh/status', {});
                        if (!active) return;
                        const ok = value.ok && value.value.servers.every((server) => server.fingerprintConfigured && (server.authType !== 'password' || server.passwordConfigured));
                        setWarn(!ok);
                    } catch {
                        if (active) {
                            setWarn(false);
                        }
                    }
                };
                check();
                const timer = window.setInterval(() => active && check(), 30000);
                return () => {
                    active = false;
                    unsubscribe();
                    window.clearInterval(timer);
                };
            }, [ctx]);
            const tag = localeTag(ctx);
            const t = (key) => translate(ctx, tag, key);
            return React.createElement('button', {
                type: 'button',
                className: 'dsh-ssh-footer-btn',
                'data-wide': wide,
                'data-open': open ? 'true' : 'false',
                title: t('open'),
                'aria-label': t('open'),
                'aria-expanded': open ? 'true' : 'false',
                onClick: () => panel.toggle(),
            }, ServerIcon({ size: 18 }), wide && t('open'), !open && warn ? React.createElement('span', { className: 'dsh-ssh-footer-badge', 'aria-hidden': true }) : null);
        }
        // ---- server panel -------------------------------------------------------
        function ServerPanel(ctx) {
            const [open, setOpen] = React.useState(panel.open);
            React.useEffect(() => panel.subscribe(setOpen), []);
            return open ? React.createElement(Manager, { ctx }) : null;
        }

        function Manager({ ctx }) {
            const h = React.createElement;
            const [status, setStatus] = React.useState(null);
            const [draft, setDraft] = React.useState(null);
            const [challenge, setChallenge] = React.useState(null);
            const [removing, setRemoving] = React.useState(null);
            const [filter, setFilter] = React.useState('');
            const [expanded, setExpanded] = React.useState(null);
            const [group, setGroup] = React.useState('');
            const [query, setQuery] = React.useState('');
            const [busy, setBusy] = React.useState(false);
            const [notice, setNotice] = React.useState(null);
            const [copied, setCopied] = React.useState(false);
            const [guard] = React.useState(() => ({ active: true, request: 0 }));
            const tag = localeTag(ctx);
            const t = key => translate(ctx, tag, key);
            const message = (text, error = false) => setNotice({ text, error });
            const refresh = async () => {
                const id = ++guard.request;
                try {
                    const data = await rpc(ctx, 'dsh-ssh/status', {});
                    if (guard.active && id === guard.request) {
                        setStatus(data);
                        setFilter(value => value.startsWith('group:') && !data.servers.some(s => s.group === value.slice(6)) ? '' : value);
                    }
                } catch {
                    if (guard.active && id === guard.request) message(t('unavailable'), true);
                }
            };
            React.useEffect(() => {
                guard.active = true;
                const previous = document.activeElement;
                refresh();
                const timer = window.setInterval(refresh, 30000);
                return () => {
                    guard.active = false;
                    window.clearInterval(timer);
                    previous?.focus?.();
                };
            }, []);
            const back = () => {
                setNotice(null);
                if (challenge) setChallenge(null);
                else if (draft || removing) { setDraft(null); setRemoving(null); }
                else panel.set(false);
            };
            const edit = server => {
                setNotice(null);
                setCopied(false);
                setDraft({
                    original: server?.name, revision: status.revision, password: '',
                    server: server || { name: '', host: '', port: 22, username: '', authType: 'password', hostFingerprint: '' },
                });
            };
            const change = values => {
                setNotice(null);
                setCopied(false);
                const server = { ...draft.server, ...values };
                if (server.host !== draft.server.host || Number(server.port) !== Number(draft.server.port)) {
                    server.hostFingerprint = '';
                }
                const accountChanged = server.host !== draft.server.host || Number(server.port) !== Number(draft.server.port) ||
                    server.username !== draft.server.username || server.authType !== draft.server.authType;
                setDraft({ ...draft, server, password: accountChanged ? '' : draft.password });
            };
            const quickFill = event => {
                const command = event.target.value.trim();
                if (!command) return;
                const match = /^ssh\s+(?:-p\s+(\d+)\s+)?([^\s@]+)@(\[[\da-fA-F:.]+\]|[^\s@\[\]]+)(?:\s+-p\s+(\d+))?$/.exec(command);
                if (!match || (match[1] && match[4])) return message(t('invalid'), true);
                const [, before, username, address, after] = match;
                const port = Number(before || after || 22);
                if (port < 1 || port > 65535) return message(t('invalid'), true);
                const host = address.replace(/^\[|\]$/g, '');
                if (address.startsWith('[') || host.includes(':')) {
                    if (!/^[\da-fA-F:.]+$/.test(host)) return message(t('invalid'), true);
                    try { new URL('http://[' + host + ']/'); }
                    catch { return message(t('invalid'), true); }
                }
                change({ host, username, port, name: draft.server.name || host });
                event.target.value = '';
            };
            async function submit(action, current, confirmed) {
                if (guard.busy) return;
                const { server, password, original, revision } = current;
                const port = Number(server.port);
                if (action !== 'delete' && (!server.name.trim() || !server.host.trim() || !server.username.trim() ||
                    !Number.isInteger(port) || port < 1 || port > 65535 ||
                    (server.authType === 'privateKey' && !server.privateKeyPath?.trim()))) {
                    return message(t('required'), true);
                }
                const pin = confirmed || server.hostFingerprint;
                const previous = status.servers.find(item => item.name === original);
                if (action !== 'delete' && server.authType === 'password' && !password &&
                    (!previous?.passwordConfigured || previous.host !== server.host || previous.port !== port ||
                     previous.username !== server.username || previous.hostFingerprint !== pin)) {
                    return message(t('PASSWORD_REQUIRED'), true);
                }
                guard.busy = true;
                setBusy(true);
                setNotice(null);
                setChallenge(null);
                try {
                    const result = await rpc(ctx, 'dsh-ssh/manage', {
                        action, original, revision,
                        server: { ...server, port, hostFingerprint: pin },
                        password: pin && server.authType === 'password' && action !== 'delete' ? password : undefined,
                    });
                    if (!guard.active) return;
                    if (result.fingerprint) {
                        setCopied(false);
                        setChallenge({ fingerprint: result.fingerprint, current, action });
                        return;
                    }
                    if (result.saved) {
                        setDraft(null);
                        setRemoving(null);
                        setQuery(''); setFilter(''); setExpanded(null);
                        message(action === 'delete' ? t('removed') : t('saved') + ' · ' + result.durationMs + ' ms');
                        await refresh();
                    } else {
                        if (!draft) await refresh();
                        if (draft && confirmed) setDraft({ ...draft, server: { ...server, hostFingerprint: confirmed } });
                        message(server.name + ' · ' + t('verified') + ' · ' + result.durationMs + ' ms' + (draft ? ' · ' + t('unsaved') : ''));
                    }
                } catch (error) {
                    if (!guard.active) return;
                    const msg = error.message || '';
                    const key = ['STALE', 'DUPLICATE', 'PASSWORD_REQUIRED', 'HOST_KEY_CHANGED'].includes(msg) ? msg
                        : /authentication|password is stored/i.test(msg) ? 'failed'
                        : /timeout|timed out/i.test(msg) ? 'timeout'
                        : /ECONNREFUSED/.test(msg) ? 'refused'
                        : /ENOTFOUND|EAI_AGAIN/.test(msg) ? 'dns' : null;
                    message(key ? t(key) : msg || t('unavailable'), true);
                } finally {
                    guard.busy = false;
                    if (guard.active) setBusy(false);
                }
            }
            const organize = async (server, favorite, group) => {
                if (guard.busy) return;
                guard.busy = true;
                setBusy('organize');
                setNotice(null);
                try {
                    await rpc(ctx, 'dsh-ssh/manage', { action: 'organize', original: server.name, revision: status.revision, favorite, group });
                    setExpanded(null);
                    if (filter.startsWith('group:') && group.trim() !== server.group) setFilter('');
                } catch (error) {
                    message(t(error.message === 'STALE' ? 'STALE' : 'unavailable'), true);
                } finally {
                    await refresh();
                    guard.busy = false;
                    if (guard.active) setBusy(false);
                }
            };
            const copyValue = async value => {
                if (!value) return message(t('copyError'), true);
                try { await navigator.clipboard.writeText(value); message(t('copied')); }
                catch { message(t('copyError'), true); }
            };
            const button = (key, onClick, style = '') => h('button', {
                type: 'button', className: 'dsh-ssh-btn ' + style, onClick, disabled: !!busy,
            }, t(key));
            const primary = 'dsh-ssh-btn-primary';
            const danger = 'dsh-ssh-danger';
            const actions = (...children) => h('div', { className: 'dsh-ssh-actions' }, ...children);
            const input = props => h('input', { className: 'dsh-ssh-input', disabled: !!busy, autoComplete: 'off', ...props });
            const identity = server => server.username + '@' + server.host + ':' + server.port;
            const fingerprint = pin => h('div', { className: 'dsh-ssh-key' },
                h('strong', null, t('pin')), h('code', null, pin),
                button(copied ? 'copied' : 'copy', async () => {
                    try { await navigator.clipboard.writeText(pin); setCopied(true); }
                    catch { message(t('unavailable'), true); }
                }));
            let title = t('title'), content, footer;
            if (challenge) {
                title = t('first');
                content = h('div', { className: 'dsh-ssh-card' },
                    h('strong', null, identity(challenge.current.server)), fingerprint(challenge.fingerprint), t('compare'));
                footer = actions(button('back', back), button('trust', () => submit(challenge.action, challenge.current, challenge.fingerprint), primary));
            } else if (removing) {
                title = t('remove');
                content = h('div', { className: 'dsh-ssh-card' }, h('strong', null, removing.original),
                    identity(removing.server), t('confirm'));
                footer = actions(button('cancel', back), button('remove', () => submit('delete', removing), danger));
            } else if (draft) {
                const { server } = draft;
                title = draft.original ? t('edit') + ' · ' + draft.original : t('add');
                const field = (key, label = key, options = {}) => h('label', null, t(label), input({
                    value: server[key] ?? '', onChange: e => change({ [key]: e.target.value }), ...options,
                }));
                const stored = status.servers.find(item => item.name === draft.original);
                const keep = stored?.passwordConfigured && stored.host === server.host && stored.port === Number(server.port) &&
                    stored.username === server.username && stored.hostFingerprint === server.hostFingerprint;
                content = h(React.Fragment, null,
                    !draft.original && input({
                        placeholder: t('quick'), 'aria-label': t('quick'), onBlur: quickFill,
                        onChange: e => {
                            if (e.nativeEvent.inputType === 'insertFromPaste') quickFill(e);
                            else setNotice(null);
                        },
                        onKeyDown: e => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                quickFill(e);
                            }
                        },
                    }),
                    field('name', 'name', { autoFocus: true }),
                    h('div', { className: 'dsh-ssh-fields' }, field('host'), field('port', 'port', { type: 'number', min: 1, max: 65535 })),
                    field('username', 'user'),
                    h('label', null, t('auth'), h('select', { className: 'dsh-ssh-input', value: server.authType, disabled: !!busy,
                        onChange: e => change({ authType: e.target.value }) },
                    h('option', { value: 'password' }, t('password')), h('option', { value: 'privateKey' }, t('keyReady')))),
                    server.authType === 'privateKey' ? field('privateKeyPath', 'privateKey') :
                        h('label', null, t('password'), input({ type: 'password', autoComplete: 'new-password',
                            placeholder: keep ? t('keep') : t('password'), value: draft.password,
                            onChange: e => { setDraft({ ...draft, password: e.target.value }); setNotice(null); } })),
                    server.hostFingerprint && fingerprint(server.hostFingerprint));
                footer = actions(button('test', () => submit('test', draft)), button('cancel', back),
                    button('save', () => submit('save', draft), primary));
            } else if (status) {
                const groups = [...new Set(status.servers.map(s => s.group).filter(Boolean))].sort();
                const items = status.servers.filter(s => {
                    if (filter === 'star' && !s.favorite || filter === 'recent' && !s.lastUsed) return false;
                    if (filter.startsWith('group:') && filter.slice(6) !== s.group) return false;
                    return [s.name, identity(s), s.group].join(' ').toLowerCase().includes(query.trim().toLowerCase());
                }).sort((a, b) => (filter === 'recent' ? 0 : Number(!!b.favorite) - Number(!!a.favorite)) ||
                    (b.lastUsed || 0) - (a.lastUsed || 0));
                content = h(React.Fragment, null,
                    status.servers.length > 0 && h('div', { className: 'dsh-ssh-tools' },
                        h('select', { className: 'dsh-ssh-input', 'aria-label': t('group'), value: filter,
                            onChange: e => { setFilter(e.target.value); setExpanded(null); } },
                            h('option', { value: '' }, t('all')), h('option', { value: 'star' }, t('favorites')),
                            h('option', { value: 'recent' }, t('recent')),
                            ...groups.map(g => h('option', { key: g, value: 'group:' + g }, t('group') + ' · ' + g))),
                        input({ type: 'search', placeholder: t('search'), 'aria-label': t('search'),
                        autoFocus: true, value: query, onChange: e => setQuery(e.target.value) })),
                    !items.length && h('div', { className: 'dsh-ssh-empty' }, ServerIcon({ size: 32 }), t(query || filter ? 'empty' : 'none')),
                    ...items.map(server => {
                        const missing = !server.fingerprintConfigured || (server.authType === 'password' && !server.passwordConfigured);
                        const label = !server.fingerprintConfigured ? 'fingerprint' : missing ? 'needsPassword' :
                            server.connected ? 'connected' : server.authType === 'password' ? 'stored' : 'keyReady';
                        const current = { original: server.name, server, revision: status.revision };
                        return h('div', { className: 'dsh-ssh-card', key: server.name },
                            h('div', { className: 'dsh-ssh-card-top' },
                                h('button', { type: 'button', className: 'dsh-ssh-btn dsh-ssh-fav', disabled: !!busy,
                                    'aria-pressed': !!server.favorite, 'aria-label': t(server.favorite ? 'unstar' : 'star') + ' ' + server.name,
                                    onClick: () => organize(server, !server.favorite, server.group || '') }, server.favorite ? '★' : '☆'),
                                h('div', { className: 'dsh-ssh-card-main' },
                                    h('span', { className: 'dsh-ssh-card-name', title: server.name }, server.name),
                                    h('span', { className: 'dsh-ssh-card-host', title: identity(server) }, identity(server))),
                                h('span', { className: 'dsh-ssh-pill', 'data-state': missing ? 'warn' : server.connected ? 'ok' : 'idle' }, t(label))),
                            (server.group || server.lastUsed || server.testMs != null) && h('div', { className: 'dsh-ssh-meta' },
                                [server.group, server.lastUsed && t('used') + ' ' + new Date(server.lastUsed).toLocaleString(),
                                    server.testMs != null && t('tested') + ' ' + server.testMs + ' ms'].filter(Boolean).join(' · ')),
                            actions(button('more', () => {
                                setGroup(server.group || '');
                                setExpanded(expanded === server.name ? null : server.name);
                                setNotice(null);
                            }), button('edit', () => edit(server)), button('test', () => missing ? edit(server) : submit('test', current))),
                            expanded === server.name && h(React.Fragment, null,
                                h('div', { className: 'dsh-ssh-tools' },
                                    input({ value: group, list: 'dsh-ssh-groups', maxLength: 40, placeholder: t('groupHint'),
                                        'aria-label': t('groupHint'), onChange: e => setGroup(e.target.value) }),
                                    h('datalist', { id: 'dsh-ssh-groups' }, ...groups.map(g => h('option', { key: g, value: g }))),
                                    button('apply', () => organize(server, !!server.favorite, group))),
                                actions(button('copyHost', () => copyValue(server.host)), button('copyUser', () => copyValue(server.username)),
                                    button('copyCmd', () => {
                                        const safe = /^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(server.username) && /^[a-zA-Z0-9_:][a-zA-Z0-9_.:-]*$/.test(server.host);
                                        copyValue(safe && 'ssh -p ' + server.port + ' ' + server.username + '@' + server.host);
                                    })),
                                actions(button('duplicate', () => {
                                    setNotice(null);
                                    setDraft({ revision: status.revision, password: '', server: {
                                        name: '', host: server.host, port: server.port, username: server.username,
                                        authType: server.authType, privateKeyPath: server.privateKeyPath, hostFingerprint: '',
                                    } });
                                }), button('remove', () => { setRemoving(current); setNotice(null); }, danger))));

                    }));
            } else if (!notice) content = t('loading');

            return h('div', { className: 'dsh-ssh-shade',
                onMouseDown: e => { if (e.target === e.currentTarget && !draft && !busy) back(); },
                onKeyDown: e => {
                    if (e.key === 'Escape') { e.stopPropagation(); if (!busy) back(); }
                    if (e.key === 'Tab') {
                        const nodes = e.currentTarget.querySelectorAll('button:enabled,input:enabled,select:enabled');
                        const first = nodes[0], last = nodes[nodes.length - 1];
                        if (e.target === (e.shiftKey ? first : last)) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
                    }
                } },
                h('section', { className: 'dsh-ssh-panel', role: 'dialog', 'aria-modal': true, 'aria-label': title },
                    h('div', { className: 'dsh-ssh-panel-head' },
                        h('span', { className: 'dsh-ssh-head-glyph' }, ServerIcon({ size: 18 })),
                        h('div', { className: 'dsh-ssh-panel-title' }, h('span', { className: 'dsh-ssh-panel-title-text' }, title)),
                        status && !footer && button('add', () => edit(null), primary),
                        h('button', { type: 'button', className: 'dsh-ssh-close', autoFocus: true, disabled: !!busy,
                            'aria-label': t('close'), onClick: () => panel.set(false) }, CloseIcon())),
                    h('div', { className: 'dsh-ssh-panel-body' }, content),
                    (busy || notice) && h('div', { className: 'dsh-ssh-feedback', role: 'status', 'data-error': !!notice?.error },
                        busy ? t(busy === 'organize' ? 'updating' : 'testing') : notice.text),
                    footer && h('div', { className: 'dsh-ssh-panel-foot' }, footer)));
        }
        return {
            inject: ['slots', 'locale', 'connection'],
            apply(ctx) {
                const cleanups = [];
                const own = (dispose) => {
                    if (typeof dispose === 'function')
                        cleanups.push(dispose);
                };
                for (const id of Object.keys(DICTS)) {
                    try {
                        own(ctx.locale.register(NS, id, DICTS[id]));
                    } catch {
                        // Components fall back to the bundled dictionaries below.
                    }
                }
                const openFromPet = event => {
                    event.preventDefault();
                    panel.set(true);
                };
                window.addEventListener?.('dsh-pet:ssh', openFromPet);
                own(() => window.removeEventListener?.('dsh-pet:ssh', openFromPet));
                own(registerStyles());
                own(ctx.slots.inject('shell.overlay', () => ctx.slots.register({
                    name: 'shell.overlay', id: 'dsh-ssh-panel', order: 6, label: 'SSH',
                }, () => ServerPanel(ctx))));
                own(ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
                    name: 'sidebar.footer.action', id: 'dsh-ssh-toggle', order: 5, label: 'SSH',
                }, (props) => FooterToggle(ctx, props?.wide !== false))));
                let disposed = false;
                return () => {
                    if (disposed)
                        return;
                    disposed = true;
                    for (const dispose of cleanups) {
                        try {
                            dispose();
                        } catch {
                            // Keep disposing the remaining resources.
                        }
                    }
                };
            },
        };
    },
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

test('SSH client opens from sidebar and pet without a composer button, without a timer service and releases intervals', () => {
    const slots = new Map(), timers = new Set(), cleanups = [];
    const React = {
        createElement: (type, props, ...children) => ({type, props, children}),
        useState: value => [typeof value === 'function' ? value() : value, () => {}],
        useEffect: fn => cleanups.push(fn()),
    };
    let plugin;
    const listeners = new Map();
    const window = {
        addEventListener: (name, fn) => listeners.set(name, fn),
        removeEventListener: name => listeners.delete(name),
        __ModuleLoader__: {load: registration => { plugin = registration.factory(() => React); }},
        setInterval: fn => timers.add(fn) && fn,
        clearInterval: fn => timers.delete(fn),
    };
    runInNewContext(readFileSync(new URL('../client.js', import.meta.url), 'utf8'), {window, document: {}});
    const ctx = {
        locale: {getLocale: () => 'zh', register: () => {}},
        slots: {inject: (_, fn) => fn(), register: ({name}, fn) => { slots.set(name, fn); return () => slots.delete(name); }},
        connection: {rpc: {call: async () => ({ok: true, value: {servers: []}})}},
    };
    assert.ok(plugin.inject.every(key => key in ctx));
    const dispose = plugin.apply(ctx);
    const overlay = slots.get('shell.overlay');
    assert.equal(overlay(), null);
    const toggle = slots.get('sidebar.footer.action')({wide: true});
    assert.equal(toggle.props['aria-label'], 'SSH 服务器');
    toggle.props.onClick();
    assert.equal(overlay().type.name, 'Manager');
    toggle.props.onClick();
    assert.equal(overlay(), null);
    assert.equal(slots.has('conversation.composer.dock'), false);
    listeners.get('dsh-pet:ssh')({ preventDefault() {} });
    const modal = overlay();
    assert.equal(modal.type(modal.props).children[0].props.role, 'dialog');
    assert.equal(timers.size, 2);
    for (const cleanup of cleanups) cleanup();
    dispose();
    assert.equal(timers.size, 0);
    assert.equal(slots.size, 0);
});

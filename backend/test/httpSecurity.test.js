const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const cors = require('cors');
const { createHash } = require('node:crypto');
const { configureSecurity, mountRateLimits } = require('../src/middleware/security');
const { connectRedis, disconnectRedis } = require('../src/config/redis');

const defaults = { NODE_ENV: 'test', API_RATE_LIMIT_MAX: '100' };

async function serve(t, app) {
    const server = await new Promise(resolve => {
        const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    t.after(() => new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
    }));
    const base = `http://127.0.0.1:${server.address().port}`;
    return (path, options) => fetch(`${base}${path}`, options);
}

function securityApp(env = {}, redisClient = null) {
    const app = express();
    const limits = configureSecurity(app, { env: { ...defaults, ...env }, redisClient });
    app.use(cors({ exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'Retry-After'] }));
    mountRateLimits(app, limits);
    app.use(express.json());
    app.use((req, res) => res.json({ success: true }));
    return app;
}

const post = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' };

test('Helmet headers cover health and 429 responses; CORS exposes retry headers', async t => {
    const request = await serve(t, securityApp({ API_RATE_LIMIT_MAX: '1' }));
    const health = await request('/api/v1/health');
    assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(health.headers.get('x-powered-by'), null);
    assert.equal(health.headers.get('strict-transport-security'), null);
    assert.ok(!health.headers.get('content-security-policy').includes('upgrade-insecure-requests'));
    assert.equal((await request('/api/v1/rooms')).status, 200);
    const blocked = await request('/api/v1/rooms', { headers: { Origin: 'http://localhost:5173' } });
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get('access-control-allow-origin'), '*');
    assert.match(blocked.headers.get('access-control-expose-headers'), /Retry-After/);
    assert.equal(blocked.headers.get('x-content-type-options'), 'nosniff');
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.ok(blocked.headers.get('ratelimit'));
    assert.equal(blocked.headers.get('x-ratelimit-limit'), null);
    assert.equal((await blocked.json()).code, 'RATE_LIMIT_EXCEEDED');
    assert.equal((await request('/api/v1/rooms', { method: 'OPTIONS' })).status, 204);

    const production = await serve(t, securityApp({ NODE_ENV: 'production' }));
    const response = await production('/api/v1/health');
    assert.ok(response.headers.get('strict-transport-security'));
    assert.match(response.headers.get('content-security-policy'), /upgrade-insecure-requests/);
});

test('general API limit skips liveness and VNPAY GET callbacks only', async t => {
    const request = await serve(t, securityApp({ API_RATE_LIMIT_MAX: '1' }));
    assert.equal((await request('/api/v1/rooms')).status, 200);
    assert.equal((await request('/api/v1/students')).status, 429);
    for (const path of ['/api/health', '/api/v1/health', '/api/v1/HEALTH/',
        '/api/v1/webhooks/vnpay-ipn', '/api/v1/webhooks/vnpay-return']) {
        assert.equal((await request(path)).status, 200, path);
    }
    assert.equal((await request('/api/v1/webhooks/bank', post)).status, 429);
    assert.equal((await request('/api/v1/health', post)).status, 429);
});

test('actual app limits sensitive routes before controllers and JSON parsing', async t => {
    const { createApp } = require('../server');
    const request = await serve(t, createApp({ env: {
        ...defaults, LOGIN_RATE_LIMIT_MAX: '1', PASSWORD_RESET_RATE_LIMIT_MAX: '1', CHATBOT_RATE_LIMIT_MAX: '1'
    } }));
    for (const path of ['/api/v1/auth/login', '/api/v1/auth/forgot-password', '/api/v1/auth/reset-password']) {
        assert.equal((await request(path, post)).status, 400);
        const blocked = await request(`${path.toUpperCase()}/`, { ...post, body: '{malformed' });
        assert.equal(blocked.status, 429, path);
        assert.equal((await blocked.json()).code, 'RATE_LIMIT_EXCEEDED');
    }
    assert.equal((await request('/api/v1/auth/me')).status, 401);
    assert.equal((await request('/api/v1/chatbot/message', post)).status, 401);
    assert.equal((await request('/api/v1/chatbot/message', post)).status, 429);
    assert.equal((await request('/api/v1/health')).status, 200);
    // A callback still reaches the existing signature checks.
    const callback = await request('/api/v1/webhooks/vnpay-ipn');
    assert.equal((await callback.json()).RspCode, '97');
});

test('untrusted forwarded IPs cannot evade limits; trusted proxies separate clients and group IPv6 subnets', async t => {
    t.mock.method(console, 'error', () => {}); // Library reports untrusted forwarded headers.
    const direct = await serve(t, securityApp({ API_RATE_LIMIT_MAX: '1' }));
    const forwarded = ip => ({ headers: { 'X-Forwarded-For': ip } });
    assert.equal((await direct('/api/v1/rooms', forwarded('192.0.2.1'))).status, 200);
    assert.equal((await direct('/api/v1/rooms', forwarded('192.0.2.2'))).status, 429);
    const proxied = await serve(t, securityApp({ API_RATE_LIMIT_MAX: '1', TRUST_PROXY: 'loopback' }));
    assert.equal((await proxied('/api/v1/rooms', forwarded('192.0.2.1'))).status, 200);
    assert.equal((await proxied('/api/v1/rooms', forwarded('192.0.2.2'))).status, 200);
    assert.equal((await proxied('/api/v1/rooms', forwarded('2001:db8:abcd:1200::1'))).status, 200);
    assert.equal((await proxied('/api/v1/rooms', forwarded('2001:db8:abcd:1200::2'))).status, 429);
});

test('memory counters expire and invalid security configuration fails at startup', async t => {
    const request = await serve(t, securityApp({ API_RATE_LIMIT_MAX: '1', API_RATE_LIMIT_WINDOW_MS: '300' }));
    assert.equal((await request('/api/v1/rooms')).status, 200);
    assert.equal((await request('/api/v1/rooms')).status, 429);
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal((await request('/api/v1/rooms')).status, 200);
    for (const value of ['0', '-1', '1.5', 'NaN', '2147483648']) {
        assert.throws(() => securityApp({ LOGIN_RATE_LIMIT_MAX: value }), /LOGIN_RATE_LIMIT_MAX/);
    }
    assert.throws(() => securityApp({ TRUST_PROXY: 'true' }), /invalid IP address/);
});

// Emulate Redis command replies to exercise the real RedisStore adapter without
// a service dependency. The optional integration test below uses a real Redis.
function fakeRedis() {
    const counters = new Map();
    const calls = [];
    const client = {
        unavailable: false,
        withCommandOptions(options) {
            assert.equal(options.timeout, 2000);
            assert.equal(options.rejectInFlight, true);
            return this;
        },
        async sendCommand(args) {
            calls.push(args);
            if (this.unavailable) throw new Error('Redis unavailable');
            if (args[0] === 'SCRIPT') return createHash('sha1').update(args[2]).digest('hex');
            assert.equal(args[0], 'EVALSHA');
            const key = args[3];
            let counter = counters.get(key);
            if (!counter || counter.expiresAt <= Date.now()) {
                counter = { count: 0, expiresAt: Date.now() + Number(args[4]) };
                counters.set(key, counter);
            }
            return [++counter.count, counter.expiresAt - Date.now()];
        }
    };
    return { client, calls };
}

test('RedisStore shares counters across instances, isolates scopes, and fails closed on outage', async t => {
    t.mock.method(console, 'error', () => {});
    const { client, calls } = fakeRedis();
    const env = { LOGIN_RATE_LIMIT_MAX: '1', API_RATE_LIMIT_MAX: '20', REDIS_KEY_PREFIX: 'test:' };
    const first = await serve(t, securityApp(env, client));
    const second = await serve(t, securityApp(env, client));
    assert.equal((await first('/api/v1/auth/login', post)).status, 200);
    assert.equal((await second('/api/v1/auth/login', post)).status, 429);
    assert.equal((await second('/api/v1/auth/forgot-password', post)).status, 200);
    assert.ok(calls.some(args => args[3]?.startsWith('test:rate-limit:login:')));
    assert.ok(calls.some(args => args[3]?.startsWith('test:rate-limit:forgot-password:')));
    const anotherNamespace = await serve(t, securityApp({ ...env, REDIS_KEY_PREFIX: 'other:' }, client));
    assert.equal((await anotherNamespace('/api/v1/auth/login', post)).status, 200);
    client.unavailable = true;
    const unavailable = await first('/api/v1/rooms');
    assert.equal(unavailable.status, 503);
    assert.equal((await unavailable.json()).code, 'RATE_LIMIT_UNAVAILABLE');
    assert.equal((await first('/api/v1/health')).status, 200);
    assert.equal((await first('/api/v1/webhooks/vnpay-ipn')).status, 200);
    client.unavailable = false;
    assert.equal((await first('/api/v1/rooms')).status, 200);
});

test('Redis connection is optional and configured connection errors reject startup', async t => {
    assert.equal(await connectRedis({}), null);
    await disconnectRedis(null);
    t.mock.method(console, 'error', () => {});
    const net = require('node:net');
    const server = net.createServer();
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;
    await new Promise(resolve => server.close(resolve));
    await assert.rejects(connectRedis({ REDIS_URL: `redis://127.0.0.1:${port}` }), /Cannot connect to configured Redis/);
});

test('real Redis shares counters across instances and sets expiry', {
    skip: !process.env.REDIS_TEST_URL
}, async t => {
    const client = await connectRedis({ REDIS_URL: process.env.REDIS_TEST_URL });
    const prefix = `ktx-test:${process.pid}:${Date.now()}:`;
    t.after(async () => {
        // Delete only this test's keys, never FLUSHDB or FLUSHALL.
        for await (const keys of client.scanIterator({ MATCH: `${prefix}*` })) {
            if (keys.length) await client.del(keys);
        }
        await disconnectRedis(client);
    });
    const env = { API_RATE_LIMIT_MAX: '2', REDIS_KEY_PREFIX: prefix };
    const first = await serve(t, securityApp(env, client));
    const second = await serve(t, securityApp(env, client));
    assert.equal((await first('/api/v1/rooms')).status, 200);
    assert.equal((await second('/api/v1/rooms')).status, 200);
    assert.equal((await first('/api/v1/rooms')).status, 429);
    const ttl = await client.pTTL(`${prefix}rate-limit:api:127.0.0.1`);
    assert.ok(ttl > 0 && ttl <= 60000);
});

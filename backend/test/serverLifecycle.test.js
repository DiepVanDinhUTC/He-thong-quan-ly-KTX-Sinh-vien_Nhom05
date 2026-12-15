const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const express = require('express');
const { load, spy, environment, failure } = require('./helpers/controllerHarness.cjs');
function boundaries() {
    const redis = { connectRedis: spy(async () => null), disconnectRedis: spy() };
    const db = { $disconnect: spy() };
    const mocks = { dotenv: { config() {} }, './src/config/redis': redis, './src/config/prisma': db };
    for (const name of ['contractCron', 'militaryStudentSyncCron', 'ticketSlaCron', 'studentBillNotificationCron']) mocks[`./src/cronjobs/${name}`] = {};
    return { mocks, redis, db };
}
test('server starts without scheduled side effects, exposes health and shuts down resources once', async (t) => {
    t.mock.method(console, 'log', () => {});
    environment(t).set('PORT', '0');
    const signals = {};
    const originalOnce = process.once;
    t.mock.method(process, 'once', function (event, handler) {
        if (['SIGTERM', 'SIGINT'].includes(event)) { signals[event] = handler; return this; }
        return originalOnce.call(this, event, handler);
    });
    const exit = t.mock.method(process, 'exit', () => {});
    const { mocks, redis, db } = boundaries();
    const originalLoad = Module._load;
    // startServer loads cron and Prisma after require() returns. Keep these
    // boundaries intercepted for the complete asynchronous server lifecycle.
    t.mock.method(Module, '_load', function (request, parent, isMain) {
        if (parent?.filename === path.resolve(__dirname, '../server.js') && Object.hasOwn(mocks, request)) return mocks[request];
        return originalLoad.call(this, request, parent, isMain);
    });
    const { startServer } = load('server.js', mocks);
    const server = await startServer();
    t.after(() => { if (server.listening) server.close(); });
    const result = await fetch(`http://127.0.0.1:${server.address().port}/api/health`);
    assert.deepEqual(await result.json(), { success: true, service: 'ktx-backend' });
    const timeout = t.mock.method(globalThis, 'setTimeout', () => ({ unref() {} }));
    const stop = signals.SIGTERM(); timeout.mock.restore();
    await stop; await signals.SIGINT();
    assert.equal(redis.disconnectRedis.calls.length, 1); assert.equal(db.$disconnect.calls.length, 1);
    assert.equal(exit.mock.calls[0].arguments[0], 0);
});
test('startup listen failures disconnect Redis and propagate the original error', async () => {
    const { mocks, redis } = boundaries();
    const error = failure();
    function createExpress() { const app = express(); app.listen = () => { throw error; }; return app; }
    Object.assign(createExpress, express);
    mocks.express = createExpress;
    const { startServer } = load('server.js', mocks);
    await assert.rejects(startServer(), actual => actual === error);
    assert.equal(redis.disconnectRedis.calls.length, 1);
});
test('Prisma fallback applies query strategy only to reads and installs middleware once', async (t) => {
    const previous = globalThis.__ktxPrismaClient;
    t.after(() => { if (previous === undefined) delete globalThis.__ktxPrismaClient; else globalThis.__ktxPrismaClient = previous; });
    const env = environment(t); env.set('PRISMA_RELATION_LOAD_STRATEGY', 'query'); env.set('NODE_ENV', 'test');
    const db = { $use: spy() };
    delete globalThis.__ktxPrismaClient;
    const mocks = { '@prisma/client': { PrismaClient: function () { return db; } } };
    assert.equal(load('src/config/prisma.js', mocks), db);
    assert.equal(load('src/config/prisma.js', mocks), db); assert.equal(db.$use.calls.length, 1);
    const next = spy(async args => args);
    const read = await db.$use.calls[0][0]({ action: 'findMany', args: { where: { id: 1 } } }, next);
    assert.deepEqual(read.args, { where: { id: 1 }, relationLoadStrategy: 'query' });
    const write = await db.$use.calls[0][0]({ action: 'update', args: { data: {} } }, next);
    assert.equal('relationLoadStrategy' in write.args, false);
    env.set('NODE_ENV', 'production'); load('src/config/prisma.js', mocks);
});

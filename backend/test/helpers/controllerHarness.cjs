const Module = require('node:module');
const path = require('node:path');
const assert = require('node:assert/strict');

// Replace only named external boundaries; the module under test runs unchanged.
function load(relative, replacements = {}) {
    const filename = path.resolve(__dirname, '../../', relative);
    const mocks = new Map(Object.entries(replacements).map(([key, value]) => [
        key.startsWith('.') ? path.resolve(path.dirname(filename), key) : key, value
    ]));
    const previous = Module._load;
    Module._load = function (request, parent, isMain) {
        const key = request.startsWith('.') ? path.resolve(path.dirname(parent.filename), request) : request;
        if (mocks.has(key)) return mocks.get(key);
        return previous.call(this, request, parent, isMain);
    };
    try { delete require.cache[filename]; return require(filename); }
    finally { Module._load = previous; }
}
function spy(implementation = async () => undefined) {
    const fn = (...args) => { fn.calls.push(args); return implementation(...args); };
    fn.calls = [];
    return fn;
}
function response() {
    return { statusCode: 200, body: null, headers: {},
        status(code) { this.statusCode = code; return this; },
        json(body) { this.body = body; return this; },
        set(key, value) { this.headers[key] = value; return this; },
        redirect(code, url) { this.statusCode = code; this.url = url; return this; }
    };
}
async function invoke(handler, overrides = {}, status = 200) {
    const res = response();
    await handler({ body: {}, params: {}, query: {}, user: { id: 'U1', maSV: 'SV1', role: 'STUDENT' }, buildingScope: ['A1'], ...overrides }, res);
    assert.equal(res.statusCode, status, JSON.stringify(res.body));
    return res.body;
}
const failure = (properties = {}) => Object.assign(new Error('simulated dependency failure'), properties);
const rejects = (properties = {}) => spy(async () => { throw failure(properties); });
function environment(t) {
    const originals = new Map();
    const remember = key => { if (!originals.has(key)) originals.set(key, process.env[key]); };
    t.after(() => { for (const [key, value] of originals) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
    return { set(key, value) { remember(key); process.env[key] = value; }, delete(key) { remember(key); delete process.env[key]; } };
}
function model() {
    return { findMany: spy(async () => []), findUnique: spy(async () => null), findFirst: spy(async () => null), count: spy(async () => 0),
        create: spy(async ({ data }) => ({ id: 'new-id', ...data })), update: spy(async ({ data }) => data),
        createMany: spy(async ({ data }) => ({ count: data.length })), updateMany: spy(async () => ({ count: 1 })), deleteMany: spy(async () => ({ count: 1 })), delete: spy(), upsert: spy() };
}
function database(names) {
    const db = Object.fromEntries(names.map(name => [name, model()]));
    db.$transaction = spy(async action => typeof action === 'function' ? action(db) : Promise.all(action));
    return db;
}
async function serve(t, router, middleware) {
    const express = require('express');
    const app = express();
    app.use(express.json());
    if (middleware) app.use(middleware);
    app.use(router);
    const server = await new Promise(resolve => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); });
    t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
    return async (method, url, body, status = 200) => {
        const result = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
            method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        });
        const data = await result.json();
        assert.equal(result.status, status, JSON.stringify(data));
        return data;
    };
}
module.exports = { load, spy, response, invoke, failure, rejects, environment, model, database, serve };

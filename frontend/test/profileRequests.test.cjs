const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { buildSync } = require('esbuild');

const compiled = buildSync({
  stdin: { contents: "export { authApi } from './src/services/authApi'; export { default as api } from './src/services/api';", resolveDir: path.join(__dirname, '..') },
  bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false,
  define: { 'import.meta.env': '{}' },
}).outputFiles[0].text;
const runtime = new Module(path.join(__dirname, 'profile-request-runtime.cjs'), module);
runtime.paths = module.paths;
runtime._compile(compiled, runtime.id);
const { api, authApi } = runtime.exports;
let identity = { accessToken: 'token-a' };
global.localStorage = { getItem: (key) => identity[key] || null };
const flush = () => new Promise(setImmediate);

test('simultaneous profile consumers share one read, but a later refresh reads again', async () => {
  let reads = 0;
  let release;
  api.defaults.adapter = (config) => { reads++; return new Promise((resolve) => { release = () => resolve({ data: { user: { id: 'A' } }, status: 200, headers: {}, config }); }); };
  const layout = authApi.me();
  const room = authApi.me();
  const requests = authApi.me();
  await flush();
  assert.equal(reads, 1);
  release();
  assert.deepEqual(await Promise.all([layout, room, requests]), Array(3).fill({ user: { id: 'A' } }));
  const refreshed = authApi.me();
  await flush();
  assert.equal(reads, 2);
  release();
  await refreshed;
});

test('changing account or admin test identity never shares the previous pending response', async () => {
  const pending = [];
  api.defaults.adapter = (config) => new Promise((resolve) => pending.push({ config, resolve }));
  identity = { accessToken: 'token-a' };
  const first = authApi.me();
  await flush();
  identity = { accessToken: 'token-b' };
  const second = authApi.me();
  await flush();
  identity = { accessToken: 'token-b', adminTestAccount: 'student-target' };
  const impersonated = authApi.me();
  await flush();
  assert.equal(pending.length, 3);
  pending.forEach(({ config, resolve }, index) => resolve({ data: { user: { id: index } }, config, status: 200, headers: {} }));
  assert.deepEqual((await Promise.all([first, second, impersonated])).map((result) => result.user.id), [0, 1, 2]);
  assert.equal(pending[0].config.headers.Authorization, 'Bearer token-a');
  assert.equal(pending[2].config.headers['X-Admin-Test-Account'], 'student-target');
});

test('failed requests are released so retry is possible', async () => {
  let reads = 0;
  api.defaults.adapter = async (config) => {
    if (++reads === 1) throw new Error('Temporary outage');
    return { data: { user: { id: 'recovered' } }, config, status: 200, headers: {} };
  };
  await assert.rejects(authApi.me(), /Temporary outage/);
  assert.equal((await authApi.me()).user.id, 'recovered');
  assert.equal(reads, 2);
});

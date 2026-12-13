const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { buildSync } = require('esbuild');

const compiled = buildSync({
  stdin: { contents: "export { chatbotApi } from './src/services/chatbotApi'; export { default as api } from './src/services/api';", resolveDir: path.join(__dirname, '..') },
  bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false,
  define: { 'import.meta.env': '{}' },
}).outputFiles[0].text;
const runtime = new Module(path.join(__dirname, 'chatbot-runtime.cjs'), module);
runtime.paths = module.paths;
runtime._compile(compiled, runtime.id);
const { api, chatbotApi } = runtime.exports;
global.localStorage = { getItem: (key) => key === 'accessToken' ? 'student-token' : null };

test('chatbot sends an authenticated question and reads the backend answer envelope', async () => {
  const signal = new AbortController().signal;
  api.defaults.adapter = async (config) => {
    assert.equal(config.url, '/chatbot/message');
    assert.equal(config.method, 'post');
    assert.deepEqual(JSON.parse(config.data), { message: 'Thông tin phòng ở của tôi' });
    assert.equal(config.headers.Authorization, 'Bearer student-token');
    assert.equal(config.signal, signal);
    assert.equal(config.timeout, 45000);
    return { config, status: 200, headers: {}, data: { success: true, data: { answer: 'Phòng A101\nTầng 1' } } };
  };
  assert.equal(await chatbotApi.sendMessage('Thông tin phòng ở của tôi', signal), 'Phòng A101\nTầng 1');
});

test('empty or malformed backend responses fail so the UI can offer a retry', async () => {
  for (const data of [{ success: false }, { success: true }, { success: true, data: { answer: '  ' } }, { success: true, data: { answer: {} } }]) {
    api.defaults.adapter = async (config) => ({ config, data, status: 200, headers: {} });
    await assert.rejects(chatbotApi.sendMessage('Nội quy'), /chưa trả về câu trả lời/);
  }
});

test('leaving the student session cancels its pending chatbot request', async () => {
  const controller = new AbortController();
  api.defaults.adapter = (config) => new Promise((resolve) => {
    config.signal.addEventListener('abort', () => resolve({ config, status: 200, headers: {}, data: { success: true, data: { answer: 'Late answer' } } }), { once: true });
  });
  const pending = chatbotApi.sendMessage('Nội quy', controller.signal);
  await new Promise(setImmediate);
  controller.abort();
  await assert.rejects(pending, (error) => error.code === 'ERR_CANCELED');
});

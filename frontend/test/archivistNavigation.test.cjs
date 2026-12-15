const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { buildSync } = require('esbuild');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { MemoryRouter } = require('react-router-dom');
const { Provider } = require('react-redux');
const { configureStore } = require('@reduxjs/toolkit');

global.localStorage = { getItem: () => null };
const compiled = buildSync({
  entryPoints: [path.join(__dirname, '../src/pages/ArchivistManagement.jsx')],
  bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false,
  define: { 'import.meta.env': '{}' },
}).outputFiles[0].text;
const runtime = new Module(path.join(__dirname, 'archivist-navigation-runtime.cjs'), module);
runtime.paths = module.paths;
runtime._compile(compiled, runtime.id);
const ArchivistManagement = runtime.exports.default;

const renderPage = (url) => {
  const store = configureStore({ reducer: () => ({ auth: { user: { role: 'ARCHIVIST', hoTen: 'Cán bộ hồ sơ' } } }) });
  return renderToStaticMarkup(React.createElement(Provider, { store },
    React.createElement(MemoryRouter, { initialEntries: [url] }, React.createElement(ArchivistManagement))));
};

test('archivist home links Hồ sơ DKTT to the working temporary residence page', () => {
  const home = renderPage('/archive-management');
  assert.match(home, /Xin chào/);
  assert.match(home, /href="\/archive-management\?section=residence-registration"/);
  const residence = renderPage('/archive-management?section=residence-registration');
  assert.match(residence, /Đăng ký tạm trú<\/h2>/);
  assert.match(residence, /Lọc trạng thái tạm trú/);
  assert.doesNotMatch(residence, /Xin chào/);
});

test('temporary-residence bookmarks still open the registration page', () => {
  const page = renderPage('/archive-management?section=temporary-residence');
  assert.match(page, /Đăng ký tạm trú<\/h2>/);
  assert.match(page, /aria-current="page"[^>]*href="\/archive-management\?section=residence-registration"/);
});

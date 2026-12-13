const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const { buildSync } = require('esbuild');

// Bundle JSX in memory to exercise the real providers and student screens.
const filename = path.join(__dirname, 'student-language-runtime.cjs');
const bundle = buildSync({
  stdin: {
    contents: `
      import React from 'react';
      import { renderToStaticMarkup } from 'react-dom/server';
      import { StaticRouter } from 'react-router-dom/server';
      import { Provider } from 'react-redux';
      import { configureStore } from '@reduxjs/toolkit';
      import { StudentLanguageProvider, StudentLanguageSelect } from './src/i18n/StudentLanguage';
      import { translateStudentText } from './src/i18n/translate';
      import StudentLayout from './src/components/StudentLayout';
      import StudentPortal from './src/pages/StudentPortal';
      import StudentFeedback from './src/pages/StudentFeedback';
      import DormitoryRules from './src/components/DormitoryRules';
      import MyRoom from './src/pages/MyRoom';
      import RoomRegistration from './src/pages/RoomRegistration';
      import ServiceRegistration from './src/pages/ServiceRegistration';
      import BillPayment from './src/pages/BillPayment';
      import TicketReport from './src/pages/TicketReport';
      import MilitaryStudentStay from './src/pages/MilitaryStudentStay';
      import LoginPortal from './src/pages/LoginPortal';
      import ForgotPassword from './src/pages/ForgotPassword';
      import { roomTypes } from './src/utils/roomTypes';
      export { translateStudentText, roomTypes };
      export function render(screen, scoped = true) {
        const store = configureStore({ reducer: () => ({ auth: { user: { role: 'STUDENT', hoTen: 'Nguyễn An', maSV: 'SV001' } } }) });
        const screens = { layout: <StudentLayout />, portal: <StudentPortal />, feedback: <StudentFeedback />, rules: <DormitoryRules />, select: <StudentLanguageSelect />, room: <MyRoom />, registration: <RoomRegistration />, services: <ServiceRegistration />, bills: <BillPayment />, repairs: <TicketReport />, military: <MilitaryStudentStay />, login: <LoginPortal />, recovery: <ForgotPassword /> };
        return renderToStaticMarkup(<Provider store={store}><StaticRouter location='/student-portal'>{scoped ? <StudentLanguageProvider>{screens[screen]}</StudentLanguageProvider> : screens[screen]}</StaticRouter></Provider>);
      }
    `,
    resolveDir: path.join(__dirname, '..'),
    loader: 'jsx',
  },
  bundle: true,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  define: { 'import.meta.env': '{}' },
  write: false,
}).outputFiles[0].text;
const runtime = new Module(filename, module);
global.localStorage = { getItem: () => null };
runtime.filename = filename;
runtime.paths = module.paths;
runtime._compile(bundle, filename);
const { render, translateStudentText: t, roomTypes } = runtime.exports;

test('English preference reaches navigation, forms, home and complete rules', () => {
  global.localStorage = { getItem: () => 'en' };
  assert.match(render('layout'), /Invoices &amp; payments/);
  assert.match(render('portal'), /Hello,/);
  assert.match(render('portal'), /Nguyễn An/);
  assert.match(render('feedback'), /Submit feedback/);
  assert.match(render('rules'), /Article 5: Environmental hygiene/);
  assert.match(render('select'), /value="en"[^>]*selected=""/);
});

test('Vietnamese defaults work with missing, invalid or blocked storage', () => {
  for (const getItem of [() => null, () => 'fr', () => { throw new Error('Storage blocked'); }]) {
    global.localStorage = { getItem };
    assert.match(render('feedback'), /Đánh giá &amp; Góp ý/);
  }
});

test('all student workflows render English labels without requiring API responses', () => {
  global.localStorage = { getItem: () => 'en' };
  for (const [screen, text] of Object.entries({ room: 'My room', registration: 'Dormitory accommodation application', services: 'Dormitory service registration', bills: 'Invoices &amp; payments', repairs: 'Issue category', military: 'My defence education course', login: 'Sign in', recovery: 'Student password recovery' })) {
    assert.ok(render(screen).includes(text), `${screen} should display ${text}`);
  }
});

test('student language does not change shared content outside its provider', () => {
  global.localStorage = { getItem: () => 'en' };
  assert.match(render('rules', false), /Điều 1: Quy định chung/);
});

test('messages interpolate identifiers and preserve unknown content', () => {
  assert.equal(t('Đã gửi đơn {0} với phòng mong muốn {1}.', 'en', { 0: 'DK001', 1: 'A.101' }), 'Application DK001 submitted with preferred room A.101.');
  assert.equal(t('Đã gửi đơn DK001 với phòng mong muốn A.101.', 'en'), 'Application DK001 submitted with preferred room A.101.');
  assert.equal(t('Nội dung riêng của sinh viên', 'en'), 'Nội dung riêng của sinh viên');
  assert.equal(t('constructor', 'en'), 'constructor');
  assert.equal(t(null, 'en'), null);
  assert.equal(t('Hóa đơn', 'vi'), 'Hóa đơn');
});

test('every selectable room type has translated labels and amenities', () => {
  for (const room of roomTypes.filter((item) => item.capacities.length)) {
    assert.notEqual(t(room.label, 'en'), room.label);
    assert.notEqual(t(room.detail, 'en'), room.detail);
  }
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { findFAQ } = require('../src/services/chatbotFaqService');
const { faqs } = require('../data/chatbot-faq.json');

// The guidance flow must work without a database connection or an AI API key.
const dataPath = require.resolve('../src/services/chatbotDataService');
require.cache[dataPath] = {
    id: dataPath, filename: dataPath, loaded: true,
    exports: Object.fromEntries(['getStudentRoom', 'getTemporaryResidenceStatus', 'getStudentTickets']
        .map((name) => [name, async () => { throw new Error('Guidance must not query personal data'); }])),
};
const { processChatbotQuestion, detectPersonalIntent } = require('../src/services/chatbotService');

test('all configured FAQ questions resolve to their own answer', () => {
    assert.equal(new Set(faqs.map((faq) => faq.id)).size, faqs.length);
    for (const faq of faqs) {
        for (const question of faq.questions) assert.equal(findFAQ(question)?.id, faq.id, question);
    }
});

test('requested topics return curated answers without personal data or AI calls', async () => {
    const cases = [
        ['Nội quy ký túc xá là gì?', 23],
        ['Quy trình thanh toán hóa đơn?', 24],
        ['Quy trình báo hỏng CSVC?', 25],
        ['Địa chỉ ktx khu 1, khu 2 nằm ở đâu?', 26],
        ['Quy trình góp ý, phản ánh.', 29],
        ['Hướng dẫn gửi phiếu sửa chữa', 25],
    ];
    for (const [question, id] of cases) {
        const result = await processChatbotQuestion(question, 'SV001');
        assert.equal(result.source, 'FAQ', question);
        assert.equal(result.faqId, id, question);
        assert.equal(result.answer, faqs.find((faq) => faq.id === id).answer);
    }
});

test('location matching preserves single digit area numbers', () => {
    assert.equal(findFAQ('Cho tôi địa chỉ của khu 1')?.id, 27);
    assert.equal(findFAQ('Cho tôi địa chỉ của khu 2')?.id, 28);
    assert.match(findFAQ('Khu 1 ở đâu?').answer, /99 Nguyễn Chí Thanh/);
    assert.match(findFAQ('Khu 2 ở đâu?').answer, /3 Cầu Giấy/);
});

test('personal status questions still use their intended data flow', () => {
    assert.equal(detectPersonalIntent('Tiến độ phiếu báo hỏng của tôi'), 'tickets');
    assert.equal(detectPersonalIntent('Thông tin phòng ở của tôi'), 'room');
    assert.equal(detectPersonalIntent('Trạng thái tạm trú của tôi'), 'temporaryResidence');
    assert.equal(detectPersonalIntent('Quy trình báo hỏng CSVC?'), null);
});

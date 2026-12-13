
const fs = require('fs');
const path = require('path');

// Đọc dữ liệu FAQ từ file JSON
const faqPath = path.join(__dirname, '../../data/chatbot-faq.json');

const faqData = JSON.parse(
    fs.readFileSync(faqPath, 'utf8')
);

// Các từ thường gặp nhưng ít có ý nghĩa khi so khớp
const stopWords = new Set([
    'la', 'thi', 'co', 'khong', 'toi', 'em', 'anh',
    'cho', 'cua', 've', 'o', 'nhu', 'nao', 'gi',
    'duoc', 'mot', 'nhung', 'cac', 'va', 'xin',
    'hoi', 'biet', 'minh', 'can', 'phai', 'theo',
    'khi', 'tai', 'nhung',

    // Các từ khóa chung về KTX
    'ky', 'tuc', 'xa', 'ktx',
    'sinh', 'vien', 'noi', 'tru'
]);

// Chuẩn hóa câu hỏi để dễ so sánh
function normalizeText(text) {
    return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Tách câu thành các từ có ý nghĩa
function getKeywords(text) {
    return normalizeText(text)
        .split(' ')
        .filter(word => (word.length > 1 || /^\d+$/.test(word)) && !stopWords.has(word));
}

// Tính mức độ giống nhau giữa hai câu bằng Jaccard
function calculateSimilarity(userQuestion, faqQuestion) {
    const userWords = new Set(getKeywords(userQuestion));
    const faqWords = new Set(getKeywords(faqQuestion));

    if (userWords.size === 0 || faqWords.size === 0) {
        return 0;
    }

    let matchedWords = 0;

    for (const word of userWords) {
        if (faqWords.has(word)) {
            matchedWords++;
        }
    }

    const totalWords = new Set([
        ...userWords,
        ...faqWords
    ]).size;

    return matchedWords / totalWords;
}

// Tìm câu trả lời phù hợp nhất
function findFAQ(userQuestion) {
    if (typeof userQuestion !== 'string' || !userQuestion.trim()) {
        return null;
    }

    const normalizedQuestion = normalizeText(userQuestion);

    let bestFAQ = null;
    let highestScore = 0;

    for (const faq of faqData.faqs) {
        for (const question of faq.questions) {
            const normalizedFAQQuestion = normalizeText(question);

            // Nếu câu hỏi giống hệt nhau
            if (normalizedQuestion === normalizedFAQQuestion) {
                return faq;
            }

            const score = calculateSimilarity(
                userQuestion,
                question
            );

            if (score > highestScore) {
                highestScore = score;
                bestFAQ = faq;
            }
        }
    }

    // Chỉ trả kết quả khi độ tương đồng đạt ngưỡng
    if (highestScore >= 0.35) {
        return bestFAQ;
    }

    return null;
}

// Xuất hàm để các file khác sử dụng
module.exports = {
    findFAQ,
    normalizeText,
    calculateSimilarity
};

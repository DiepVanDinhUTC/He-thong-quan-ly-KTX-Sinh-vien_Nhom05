
const chatbotService = require('../services/chatbotService');

// Xử lý yêu cầu gửi câu hỏi đến chatbot
const sendMessage = async (req, res) => {
    try {
        const { message } = req.body;

        // Kiểm tra câu hỏi
        if (typeof message !== 'string' || !message.trim()) {
            return res.status(400).json({
                success: false,
                message: 'Vui lòng nhập nội dung câu hỏi.'
            });
        }

        // Giới hạn độ dài câu hỏi
        if (message.trim().length > 1000) {
            return res.status(400).json({
                success: false,
                message: 'Câu hỏi không được vượt quá 1000 ký tự.'
            });
        }

        // Gọi service xử lý chatbot
        const maSV = req.user.maSV;

        if (!maSV) {
            return res.status(403).json({
                success: false,
                message: 'Tài khoản không có thông tin sinh viên.'
            });
}

        const result = await chatbotService.processChatbotQuestion(
            message,
            maSV
        );

        // Trả kết quả về frontend
        return res.status(200).json({
            success: true,
            data: {
                question: message.trim(),
                answer: result.answer,
                source: result.source,
                category: result.category,
                faqId: result.faqId
            }
        });

    } catch (error) {
        console.error('[Chatbot Controller Error]:', error.message);

        return res.status(500).json({
            success: false,
            message: error.message || 'Không thể xử lý câu hỏi lúc này.'
        });
    }
};

module.exports = {
    sendMessage
};


const express = require('express');
const router = express.Router();

const chatbotController = require('../../../controllers/chatbotController');
const { protect } = require('../../../middleware/authMiddleware');
const { restrictTo } = require('../../../middleware/rbacMiddleware');
const ROLES = require('../../../config/roles');

// Yêu cầu đăng nhập và chỉ cho phép sinh viên sử dụng chatbot
router.use(protect);

router.post(
    '/message',
    restrictTo(ROLES.STUDENT, ROLES.MILITARY_STUDENT),
    chatbotController.sendMessage
);

module.exports = router;

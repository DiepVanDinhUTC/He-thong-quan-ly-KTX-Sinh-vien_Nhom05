const express = require('express');
const cors = require('cors');
const { configureSecurity, mountRateLimits } = require('./src/middleware/security');
const { connectRedis, disconnectRedis } = require('./src/config/redis');
require('dotenv').config();

function createApp(options = {}) {
    const app = express();
    const limits = configureSecurity(app, options);

    // Middleware xử lý JSON và CORS
    app.use(cors({ exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'Retry-After'] }));
    mountRateLimits(app, limits);
    app.use(express.json({ limit: '10mb' }));

    app.get('/api/health', (req, res) => {
        res.status(200).json({ success: true, service: 'ktx-backend' });
    });

    // Khai báo các Route
    const authRoutes = require('./src/routes/api/v1/auth');
    const studentRoutes = require('./src/routes/api/v1/students');
    const mockSisRoutes = require('./src/routes/api/v1/mockSisUtc');
    const contractRoutes = require('./src/routes/api/v1/contractRoutes');
    const applicationRoutes = require('./src/routes/api/v1/applications');
    const roomRoutes = require('./src/routes/api/v1/rooms');
    const paymentRoutes = require('./src/routes/api/v1/paymentRoutes');
    const webhookRoutes = require('./src/routes/api/v1/webhookRoutes');
    const ticketRoutes = require('./src/routes/api/v1/tickets');
    const studentFeedbackRoutes = require('./src/routes/api/v1/studentFeedback');
    const chatbotRoutes = require('./src/routes/api/v1/chatbot');
    const roomHousekeepingRoutes = require('./src/routes/api/v1/roomHousekeeping');
    const utilityRoutes = require('./src/routes/api/v1/utilities');
    const studentSelfServiceRoutes = require('./src/routes/api/v1/studentSelfService');
    const securityMedicalRoutes = require('./src/routes/api/v1/securityMedical');
    const staffAccountRoutes = require('./src/routes/api/v1/staffAccounts');
    const studentBillNotificationRoutes = require('./src/routes/api/v1/studentBillNotifications');
    const militaryManagementRoutes = require('./src/routes/api/v1/militaryManagement');
    const dashboardRoutes = require('./src/routes/api/v1/dashboard');
    const dangKyKtxRoutes = require('./src/routes/api/v1/dangKyKtx');
    const phongRoutes = require('./src/routes/api/v1/phongRoutes');
    const baoHongRoutes = require('./src/routes/api/v1/baoHongRoutes');
    const yTeRoutes = require('./src/routes/api/v1/yTeRoutes');
    const gdqpAllocationRoutes = require('./src/routes/api/v1/gdqpAllocationRoutes');

    // Gắn Route vào ứng dụng
    app.get('/api/v1/health', (req, res) => {
        res.status(200).json({ success: true, message: 'Backend is running' });
    });
    app.use('/api/v1/auth', authRoutes);
    app.use('/api/v1/students', studentRoutes);
    app.use('/api/v1/mock/sis-utc', mockSisRoutes);
    app.use('/api/v1/contracts', contractRoutes);
    app.use('/api/v1/applications', applicationRoutes);
    app.use('/api/v1/rooms', roomRoutes);
    app.use('/api/v1/payments', paymentRoutes);
    app.use('/api/v1/webhooks', webhookRoutes);
    app.use('/api/v1/tickets', ticketRoutes);
    app.use('/api/v1/student-feedback', studentFeedbackRoutes);
    app.use('/api/v1/chatbot', chatbotRoutes);
    app.use('/api/v1/room-housekeeping', roomHousekeepingRoutes);
    app.use('/api/v1/utilities', utilityRoutes);
    app.use('/api/v1/self-service', studentSelfServiceRoutes);
    app.use('/api/v1/security-medical', securityMedicalRoutes);
    app.use('/api/v1/staff-accounts', staffAccountRoutes);
    app.use('/api/v1/notifications', studentBillNotificationRoutes);
    app.use('/api/v1/military-management', militaryManagementRoutes);
    app.use('/api/v1/dashboard', dashboardRoutes);

    app.use('/api/v1/dang-ky-ktx', dangKyKtxRoutes);
    app.use('/api/v1/phong', phongRoutes);
    app.use('/api/v1/bao-hong', baoHongRoutes);
    app.use('/api/v1/y-te', yTeRoutes);
    app.use('/api/v1/gdqp', gdqpAllocationRoutes);

    return app;
}

async function startServer() {
    const redisClient = await connectRedis();
    let server;
    try {
        const app = createApp({ redisClient });
        const port = process.env.PORT || 5000;
        server = await new Promise((resolve, reject) => {
            const instance = app.listen(port, () => resolve(instance));
            instance.on('error', reject);
        });
        console.log(`Server KTX đang chạy tại http://localhost:${port}`);
        console.log(`[rate-limit] Store: ${redisClient ? 'Redis' : 'memory (single process)'}`);
        require('./src/cronjobs/contractCron');
        require('./src/cronjobs/militaryStudentSyncCron');
        require('./src/cronjobs/ticketSlaCron');
        require('./src/cronjobs/studentBillNotificationCron');
    } catch (error) {
        if (server) server.close();
        await disconnectRedis(redisClient);
        throw error;
    }

    let stopping = false;
    const shutdown = async () => {
        if (stopping) return;
        stopping = true;
        const deadline = setTimeout(() => process.exit(1), 10000);
        deadline.unref();
        try {
            await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
            await disconnectRedis(redisClient);
            await require('./src/config/prisma').$disconnect();
            process.exit(0);
        } catch {
            process.exit(1);
        }
    };
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
    return server;
}

if (require.main === module) {
    startServer().catch(error => {
        console.error('[startup]', error.message);
        process.exit(1);
    });
}

module.exports = { createApp, startServer };

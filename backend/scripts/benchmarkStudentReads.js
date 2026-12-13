// Read-only measurements. Output contains timings and sizes, never account data.
require('dotenv').config({ quiet: true });
const { performance } = require('node:perf_hooks');
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
globalThis.__ktxPrismaClient = db;
let queries = 0;
db.$on('query', () => queries++);
const auth = require('../src/controllers/authController');
const payments = require('../src/controllers/paymentController');
const self = require('../src/controllers/studentSelfServiceController');
const { createProtect } = require('../src/middleware/authMiddleware');

async function main() {
    const student = await db.sinhVien.findFirst({ where: { user: { isActive: true, role: 'STUDENT' }, hopDongs: { some: {} } }, select: { userId: true, maSV: true } });
    if (!student) throw new Error('No eligible benchmark account');
    const guard = createProtect({ db, includeProfile: true, jwtClient: { verify: () => ({ id: student.userId }) }, getSecret: () => 'benchmark' });
    for (const [name, handler] of [['profile', auth.me], ['payments', payments.getMyPayments], ['housing-requests', self.myHousingRequests], ['services', self.myServiceRegistrations]]) {
        for (let run = 1; run <= 3; run++) {
            const req = { user: { id: student.userId, maSV: student.maSV, role: 'STUDENT' }, get: (key) => key === 'authorization' ? 'Bearer benchmark' : '' };
            const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
            queries = 0;
            const start = performance.now();
            if (name === 'profile') await guard(req, res, () => handler(req, res));
            else await handler(req, res);
            if (res.code !== 200) throw new Error(`Failed benchmark: ${name}`);
            console.log(JSON.stringify({ name, run, ms: Math.round(performance.now() - start), queries, bytes: Buffer.byteLength(JSON.stringify(res.body)) }));
        }
    }
}
main().catch((error) => { console.error('STUDENT_BENCHMARK_FAILED', error.code || error.name); process.exitCode = 1; }).finally(() => db.$disconnect());

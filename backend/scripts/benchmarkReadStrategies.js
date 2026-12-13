// Read-only comparison of Prisma query vs join strategies on identical requests.
require('dotenv').config({ quiet: true });
const { performance } = require('node:perf_hooks');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
globalThis.__ktxPrismaClient = prisma;
let strategy = 'query';
let queries = 0;
prisma.$on('query', () => queries++);
prisma.$use(async (params, next) => {
    if (['findUnique', 'findFirst', 'findMany'].includes(params.action)) {
        params.args = { ...params.args, relationLoadStrategy: strategy };
    }
    return next(params);
});
const rooms = require('../src/controllers/roomController');
const students = require('../src/controllers/studentController');
const auth = require('../src/controllers/authController');
const contracts = require('../src/controllers/contractController');
const payments = require('../src/controllers/paymentController');
const { createProtect } = require('../src/middleware/authMiddleware');
const protect = createProtect({ db: prisma, jwtClient: { verify: () => ({ id: benchmarkAccountId }) }, getSecret: () => 'benchmark-only' });
let benchmarkAccountId;
const authGuard = (req, res) => protect({ ...req, get: (name) => name === 'authorization' ? 'Bearer benchmark-only' : '' }, res,
    () => res.json({ success: true }));
const { createDashboardController } = require('../src/controllers/dashboardController');
const dashboard = createDashboardController({ db: prisma, now: () => new Date('2026-12-13T05:00:00Z') });

// Sort object keys and arrays to compare returned content independently of SQL row order.
function canonical(value) {
    if (Array.isArray(value)) return value.map(canonical).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
    return value;
}
async function main() {
    await prisma.$connect();
    const studentAccount = await prisma.user.findFirst({ where: { role: 'STUDENT', isActive: true }, select: { id: true } });
    benchmarkAccountId = studentAccount?.id;
    const cases = [
        ['rooms', rooms.getRooms, {}],
        ['facilities-A5', rooms.getRooms, { view: 'facilities', maToaNha: 'A5' }],
        ['students', students.getAllStudents, {}],
        ['dashboard', dashboard, { months: '6' }],
        ['contracts', contracts.getContracts, {}],
        ['monthly-invoices', payments.getMonthlyInvoices, { period: '2026-12' }],
        ...(studentAccount ? [
            ['student-profile', auth.me, {}, { id: studentAccount.id, role: 'STUDENT' }],
            ['auth-guard', authGuard, {}]
        ] : [])
    ];
    const selectedCase = process.argv.find((arg) => arg.startsWith('--case='))?.slice(7);
    if (selectedCase && !cases.some(([name]) => name === selectedCase)) throw new Error('Unknown benchmark case');
    for (const [name, handler, query, user = { id: 'benchmark', role: 'ADMIN' }] of cases.filter(([name]) => !selectedCase || name === selectedCase)) {
        let baseline;
        for (const mode of ['query', 'join']) {
            strategy = mode;
            for (let run = 1; run <= 3; run++) {
                queries = 0;
                const start = performance.now();
                const res = { code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
                await handler({ query, buildingScope: null, user }, res);
                if (res.code !== 200) throw new Error(`Benchmark failed for ${name}`);
                const serialized = JSON.stringify(res.body);
                const hash = createHash('sha256').update(JSON.stringify(canonical(JSON.parse(serialized)))).digest('hex');
                if (baseline === undefined) baseline = hash;
                assert.equal(hash, baseline, `${name}: response content differs between strategies/runs`);
                console.log(JSON.stringify({ name, strategy, run, ms: Math.round(performance.now() - start), queries,
                    responseBytes: Buffer.byteLength(serialized), sameContent: true }));
            }
        }
    }
}
main().catch((error) => { console.error('READ_BENCHMARK_FAILED', error.name); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());

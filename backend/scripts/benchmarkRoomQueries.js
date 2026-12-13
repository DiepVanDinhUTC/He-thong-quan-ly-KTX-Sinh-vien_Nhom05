// Read-only benchmark: prints timings and counts, never student records or credentials.
require('dotenv').config({ quiet: true });
const { performance } = require('node:perf_hooks');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient({ log: [{ emit: 'event', level: 'query' }] });
globalThis.__ktxPrismaClient = prisma;
const { getRooms } = require('../src/controllers/roomController');
let queryCount = 0;
prisma.$on('query', () => { queryCount++; });

async function main() {
    await prisma.$connect();
    const pingStart = performance.now();
    await prisma.$queryRaw`SELECT 1`;
    console.log(JSON.stringify({ case: 'database-round-trip', ms: Math.round(performance.now() - pingStart) }));
    for (const [name, query] of [
        ['full-room-map', {}],
        ['facilities-all-buildings', { view: 'facilities' }],
        ['facilities-A5', { view: 'facilities', maToaNha: 'A5' }]
    ]) {
        for (let run = 1; run <= 2; run++) {
            queryCount = 0;
            const start = performance.now();
            const res = {
                statusCode: 200,
                status(code) { this.statusCode = code; return this; },
                json(body) { this.body = body; return this; }
            };
            await getRooms({ buildingScope: null, query }, res);
            if (res.statusCode !== 200) throw new Error(`Benchmark failed: ${name}`);
            console.log(JSON.stringify({ case: name, run, ms: Math.round(performance.now() - start),
                queries: queryCount, rooms: res.body.data.length,
                responseBytes: Buffer.byteLength(JSON.stringify(res.body)) }));
        }
    }
}
main().catch(() => { console.error('ROOM_BENCHMARK_FAILED: kiểm tra kết nối database.'); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());

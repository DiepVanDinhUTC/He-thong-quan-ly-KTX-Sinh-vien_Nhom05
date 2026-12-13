require('dotenv').config({ quiet: true });
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
const sql = readFileSync(join(__dirname, '../prisma/migrations/20261213010000_query_performance/migration.sql'), 'utf8');

prisma.$transaction(async (tx) => {
    // Do not wait indefinitely or block active writes when creating these indexes.
    await tx.$executeRawUnsafe("SET LOCAL lock_timeout = '3s'");
    await tx.$executeRawUnsafe("SET LOCAL statement_timeout = '10s'");
    for (const statement of sql.split(';').map((item) => item.trim()).filter(Boolean)) {
        await tx.$executeRawUnsafe(statement);
    }
}, { maxWait: 5000, timeout: 20000 })
    .then(() => console.log('PERFORMANCE_INDEXES_READY'))
    .catch((error) => { console.error('PERFORMANCE_INDEXES_FAILED', error.code || error.name); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());

const { PrismaClient } = require('@prisma/client');

// Reuse one connection pool across all backend modules (and nodemon reloads).
const prisma = globalThis.__ktxPrismaClient || new PrismaClient();

// Allow a deployment to fall back without removing the schema preview flag.
if (process.env.PRISMA_RELATION_LOAD_STRATEGY === 'query' && !prisma.__queryStrategyConfigured) {
    prisma.$use(async (params, next) => {
        if (['findMany', 'findFirst', 'findUnique', 'findFirstOrThrow', 'findUniqueOrThrow'].includes(params.action)) {
            params.args = { ...params.args, relationLoadStrategy: 'query' };
        }
        return next(params);
    });
    prisma.__queryStrategyConfigured = true;
}

if (process.env.NODE_ENV !== 'production') {
    globalThis.__ktxPrismaClient = prisma;
}

module.exports = prisma;

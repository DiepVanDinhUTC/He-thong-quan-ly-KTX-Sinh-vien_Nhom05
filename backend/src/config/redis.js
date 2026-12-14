const { createClient } = require('redis');

// Redis is optional for local development. A configured connection is required
// to succeed so multiple backend instances never silently use separate counters.
async function connectRedis(env = process.env) {
    if (!env.REDIS_URL?.trim()) return null;

    const client = createClient({
        url: env.REDIS_URL.trim(),
        disableOfflineQueue: true,
        socket: {
            connectTimeout: 5000,
            reconnectStrategy: (retries) => retries < 3 ? (retries + 1) * 500 : false
        }
    });
    // Do not log connection URLs or credentials from client errors.
    client.on('error', () => console.error('[redis] Connection unavailable.'));
    try {
        await client.connect();
        return client;
    } catch {
        if (client.isOpen) client.destroy();
        throw new Error('Cannot connect to configured Redis. Check REDIS_URL and restart the backend.');
    }
}

async function disconnectRedis(client) {
    if (client?.isOpen) client.destroy();
}

module.exports = { connectRedis, disconnectRedis };

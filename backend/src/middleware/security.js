const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');

function positiveInteger(env, name, fallback) {
    if (env[name] === undefined || env[name] === '') return fallback;
    const value = Number(env[name]);
    if (!Number.isSafeInteger(value) || value <= 0 || value > 2147483647) {
        throw new Error(`${name} must be a positive integer no greater than 2147483647.`);
    }
    return value;
}

function configureSecurity(app, { env = process.env, redisClient = null } = {}) {
    // Trust only explicitly named proxies/subnets, never arbitrary forwarded IPs.
    const proxies = (env.TRUST_PROXY || '').split(',').map(value => value.trim()).filter(Boolean);
    app.set('trust proxy', proxies.length ? proxies : false);
    const production = env.NODE_ENV === 'production';
    app.use(helmet({
        strictTransportSecurity: production,
        contentSecurityPolicy: {
            directives: { 'upgrade-insecure-requests': production ? [] : null }
        }
    }));

    const prefix = env.REDIS_KEY_PREFIX || 'ktx:';
    const apiWindow = positiveInteger(env, 'API_RATE_LIMIT_WINDOW_MS', 60 * 1000);
    const authWindow = positiveInteger(env, 'AUTH_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000);
    const chatbotWindow = positiveInteger(env, 'CHATBOT_RATE_LIMIT_WINDOW_MS', 60 * 1000);

    function limiter(name, windowMs, limit, options = {}) {
        const middleware = rateLimit({
            windowMs,
            limit,
            standardHeaders: 'draft-8',
            legacyHeaders: false,
            identifier: name,
            passOnStoreError: false,
            message: {
                success: false,
                code: 'RATE_LIMIT_EXCEEDED',
                message: 'Bạn gửi quá nhiều yêu cầu. Vui lòng thử lại sau.'
            },
            ...(redisClient ? {
                store: new RedisStore({
                    prefix: `${prefix}rate-limit:${name}:`,
                    sendCommand: (...args) => redisClient.withCommandOptions({ timeout: 2000, rejectInFlight: true }).sendCommand(args)
                })
            } : {}),
            ...options
        });
        return (req, res, next) => middleware(req, res, error => {
            if (!error) return next();
            console.error(`[rate-limit:${name}] Counter store unavailable.`);
            res.set('Retry-After', '5');
            return res.status(503).json({
                success: false,
                code: 'RATE_LIMIT_UNAVAILABLE',
                message: 'Dịch vụ tạm thời gián đoạn. Vui lòng thử lại sau.'
            });
        });
    }

    return {
        api: limiter('api', apiWindow, positiveInteger(env, 'API_RATE_LIMIT_MAX', 300), {
            // Payment providers retry signed callbacks; their controllers still
            // verify signatures. Liveness checks must work during Redis outages.
            skip: req => req.method === 'GET' && [
                '/health', '/webhooks/vnpay-ipn', '/webhooks/vnpay-return'
            ].includes(req.path.toLowerCase().replace(/\/+$/, ''))
        }),
        login: limiter('login', authWindow, positiveInteger(env, 'LOGIN_RATE_LIMIT_MAX', 10)),
        forgotPassword: limiter('forgot-password', authWindow, positiveInteger(env, 'PASSWORD_RESET_RATE_LIMIT_MAX', 5)),
        resetPassword: limiter('reset-password', authWindow, positiveInteger(env, 'PASSWORD_RESET_RATE_LIMIT_MAX', 5)),
        chatbot: limiter('chatbot', chatbotWindow, positiveInteger(env, 'CHATBOT_RATE_LIMIT_MAX', 30))
    };
}

// Register before body parsing so rejected requests do not reach JSON parsing,
// database queries, bcrypt, email providers, or the chatbot service.
function mountRateLimits(app, limits) {
    app.use('/api/v1', limits.api);
    app.post('/api/v1/auth/login', limits.login);
    app.post('/api/v1/auth/forgot-password', limits.forgotPassword);
    app.post('/api/v1/auth/reset-password', limits.resetPassword);
    app.post('/api/v1/chatbot/message', limits.chatbot);
}

module.exports = { configureSecurity, mountRateLimits };

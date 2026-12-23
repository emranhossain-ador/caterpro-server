import 'dotenv/config';

const getEnv = (key: string): string => {
    const value = process.env[key];
    if (!value) {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return value;
};

export const env = {
    PORT: Number(process.env.PORT ?? 3030),
    NODE_ENV: process.env.NODE_ENV ?? 'development',
    MONGO_DB_URL: getEnv('MONGO_DB_URL'),
    JWT_SECRET: getEnv('JWT_SECRET'),
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_CURRENCY: (process.env.STRIPE_CURRENCY ?? 'bdt').toLowerCase(),
    WEB_BASE_URL: (process.env.WEB_BASE_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
};
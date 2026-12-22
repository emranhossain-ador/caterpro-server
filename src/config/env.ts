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
};
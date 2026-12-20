import mongoose from 'mongoose';
import { env } from './env.js';

let connectionPromise: Promise<void> | null = null;

const connectDB = async (): Promise<void> => {
    if (mongoose.connection.readyState === 1) {
        return;
    }

    if (mongoose.connection.readyState === 2) {
        await mongoose.connection.asPromise();
        return;
    }

    if (connectionPromise) {
        await connectionPromise;
        return;
    }

    connectionPromise = mongoose.connect(env.MONGO_DB_URL, {
        dbName: 'caterprodb',
        serverSelectionTimeoutMS: 5000,
    }).then(() => {
        console.log('MongoDB connected successfully');
    }).catch((error: unknown) => {
        const message = error instanceof Error
            ? `${error.name}: ${error.message}`.replace(/mongodb(?:\+srv)?:\/\/[^\s]+/gi, '[redacted MongoDB URI]')
            : 'Unknown connection error';
        console.error('MongoDB connection failed:', message);
        throw error;
    }).finally(() => {
        connectionPromise = null;
    });

    try {
        await connectionPromise;
    } catch (error) {
        throw error;
    }
};

export default connectDB;
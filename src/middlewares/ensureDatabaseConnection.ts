import type { RequestHandler } from 'express';
import AppError from '../errors/AppError.js';
import connectDB from '../config/db.js';

const ensureDatabaseConnection: RequestHandler = async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch {
        next(new AppError(503, 'Database is currently unavailable. Please try again.'));
    }
};

export default ensureDatabaseConnection;

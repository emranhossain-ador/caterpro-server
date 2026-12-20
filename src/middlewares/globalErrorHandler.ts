import type { ErrorRequestHandler } from 'express';
import AppError from '../errors/AppError.js';



const globalErrorHandler: ErrorRequestHandler = (
    err,
    req,
    res,
    next,
) => {
    let statusCode = 500;
    let message = 'Internal Server Error';
    if (err instanceof AppError) {
        statusCode = err.statusCode;
        message = err.message;
    } else if (typeof err?.statusCode === 'number') {
        statusCode = err.statusCode;
        message = err.statusCode === 400 ? 'Invalid JSON request body' : err.message;
    } else if (err?.name === 'ValidationError') {
        statusCode = 400;
        message = err.message;
    } else if (err?.code === 11000) {
        statusCode = 409;
        message = 'A record with this unique value already exists';
    }
    if (res.headersSent) {
        return next(err);
    }
    if (statusCode === 500) {
        console.error(err);
    }
    res.status(statusCode).json({
        success: false,
        message,
    });
};
export default globalErrorHandler;
"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const AppError_js_1 = __importDefault(require("../errors/AppError.js"));
const globalErrorHandler = (err, req, res, next) => {
    let statusCode = 500;
    let message = 'Internal Server Error';
    if (err instanceof AppError_js_1.default) {
        statusCode = err.statusCode;
        message = err.message;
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
exports.default = globalErrorHandler;
//# sourceMappingURL=globalErrorHandler.js.map
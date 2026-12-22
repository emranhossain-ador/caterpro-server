import type { RequestHandler } from "express";
import AppError from "../errors/AppError.js";

export type UserRole = "customer" | "manager" | "admin";

export const authorizeRoles = (...roles: UserRole[]): RequestHandler => (req, res, next) => {
    const role = res.locals.authUserRole as UserRole | undefined;
    if (!role) {
        next(new AppError(401, "Authentication is required"));
        return;
    }
    if (!roles.includes(role)) {
        next(new AppError(403, "You do not have permission to perform this action"));
        return;
    }
    next();
};

import type { RequestHandler } from "express";
import jwt, { JwtPayload } from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import AppError from "../errors/AppError.js";

const authenticateJWT: RequestHandler = (req, res, next) => {
    const authorization = req.headers.authorization;
    if (!authorization?.startsWith("Bearer ")) {
        next(new AppError(401, "Bearer token is required"));
        return;
    }

    const token = authorization.slice("Bearer ".length).trim();
    if (!token) {
        next(new AppError(401, "Bearer token is required"));
        return;
    }

    try {
        const payload = jwt.verify(token, env.JWT_SECRET, {
            algorithms: ["HS256"],
            issuer: "caterpro-web",
            audience: "caterpro-api",
        });
        if (
            typeof payload === "string"
            || typeof payload.sub !== "string"
            || !/^[a-f\d]{24}$/i.test(payload.sub)
            || !mongoose.isValidObjectId(payload.sub)
            || !["customer", "manager", "admin"].includes(String(payload.role))
        ) {
            next(new AppError(401, "Token must contain a valid user ID and role"));
            return;
        }

        res.locals.authUserId = (payload as JwtPayload).sub;
        res.locals.authUserRole = payload.role;
        next();
    } catch {
        next(new AppError(401, "Invalid or expired token"));
    }
};

export default authenticateJWT;

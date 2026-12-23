import assert from "node:assert/strict";
import { before, test } from "node:test";
import jwt from "jsonwebtoken";
import type { NextFunction, Request, RequestHandler, Response } from "express";

const SECRET = "unit-test-jwt-secret";
const ISSUER = "caterpro-web";
const AUDIENCE = "caterpro-api";
const USER_ID = "64b7f0c2a1d3e4f5a6b7c8d9";

let authenticateJWT: RequestHandler;
let authorizeRoles: (...roles: Array<"customer" | "manager" | "admin">) => RequestHandler;

before(async () => {
    process.env.MONGO_DB_URL = "mongodb://127.0.0.1:27017/unit-test";
    process.env.JWT_SECRET = SECRET;
    ({ default: authenticateJWT } = await import("../../src/middlewares/authenticateJWT.js"));
    ({ authorizeRoles } = await import("../../src/middlewares/authorizeRoles.js"));
});

const sign = (claims: Record<string, unknown> = {}, options: jwt.SignOptions = {}) => jwt.sign(
    { sub: USER_ID, role: "customer", ...claims },
    SECRET,
    { algorithm: "HS256", issuer: ISSUER, audience: AUDIENCE, expiresIn: "5m", ...options },
);

const runMiddleware = (middleware: RequestHandler, authorization?: string) =>
    new Promise<{ locals: Record<string, unknown>; error?: { statusCode?: number; message?: string } }>((resolve) => {
        const req = { headers: authorization ? { authorization } : {} } as unknown as Request;
        const res = { locals: {} } as unknown as Response;
        let settled = false;
        const next: NextFunction = (error?: unknown) => {
            if (settled) return;
            settled = true;
            resolve({ locals: res.locals, error: error as { statusCode?: number; message?: string } | undefined });
        };
        middleware(req, res, next);
    });

test("accepts a valid signed token and exposes the user id and role", async () => {
    const result = await runMiddleware(authenticateJWT, `Bearer ${sign({ role: "manager" })}`);
    assert.equal(result.error, undefined);
    assert.equal(result.locals.authUserId, USER_ID);
    assert.equal(result.locals.authUserRole, "manager");
});

test("rejects a missing bearer token", async () => {
    const result = await runMiddleware(authenticateJWT);
    assert.equal(result.error?.statusCode, 401);
});

test("rejects a token signed with another secret", async () => {
    const forged = jwt.sign({ sub: USER_ID, role: "admin" }, "attacker-secret", {
        algorithm: "HS256", issuer: ISSUER, audience: AUDIENCE, expiresIn: "5m",
    });
    const result = await runMiddleware(authenticateJWT, `Bearer ${forged}`);
    assert.equal(result.error?.statusCode, 401);
});

test("rejects wrong issuer, wrong audience and expired tokens", async () => {
    const wrongIssuer = jwt.sign({ sub: USER_ID, role: "customer" }, SECRET, {
        algorithm: "HS256", issuer: "someone-else", audience: AUDIENCE, expiresIn: "5m",
    });
    assert.equal((await runMiddleware(authenticateJWT, `Bearer ${wrongIssuer}`)).error?.statusCode, 401);

    const wrongAudience = jwt.sign({ sub: USER_ID, role: "customer" }, SECRET, {
        algorithm: "HS256", issuer: ISSUER, audience: "other-api", expiresIn: "5m",
    });
    assert.equal((await runMiddleware(authenticateJWT, `Bearer ${wrongAudience}`)).error?.statusCode, 401);

    const expired = jwt.sign({ sub: USER_ID, role: "customer" }, SECRET, {
        algorithm: "HS256", issuer: ISSUER, audience: AUDIENCE, expiresIn: -1,
    });
    assert.equal((await runMiddleware(authenticateJWT, `Bearer ${expired}`)).error?.statusCode, 401);
});

test("rejects a tampered signature", async () => {
    const token = sign();
    const tampered = `${token.slice(0, -2)}${token.slice(-2) === "aa" ? "bb" : "aa"}`;
    assert.equal((await runMiddleware(authenticateJWT, `Bearer ${tampered}`)).error?.statusCode, 401);
});

test("rejects tokens with an unknown role or malformed user id", async () => {
    assert.equal((await runMiddleware(authenticateJWT, `Bearer ${sign({ role: "superadmin" })}`)).error?.statusCode, 401);
    assert.equal((await runMiddleware(authenticateJWT, `Bearer ${sign({ sub: "not-an-object-id" })}`)).error?.statusCode, 401);
});

test("role middleware allows only the listed roles", async () => {
    const adminOnly = authorizeRoles("admin");
    assert.equal((await runMiddleware(async (req, res, next) => {
        res.locals.authUserRole = "admin";
        await adminOnly(req, res, next);
    })).error, undefined);
    assert.equal((await runMiddleware(async (req, res, next) => {
        res.locals.authUserRole = "customer";
        await adminOnly(req, res, next);
    })).error?.statusCode, 403);
    assert.equal((await runMiddleware(adminOnly)).error?.statusCode, 401);
});

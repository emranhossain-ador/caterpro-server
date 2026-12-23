import type { NextFunction, Request, Response } from "express";
import AppError from "../../errors/AppError.js";
import { PaymentService } from "./payment.service.js";

const createCheckoutSession = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid checkout request is required");
        }
        const unexpected = Object.keys(req.body).find((key) => key !== "bookingId");
        if (unexpected) throw new AppError(400, `Unsupported checkout field: ${unexpected}`);
        const result = await PaymentService.createCheckoutSession(res.locals.authUserId, req.body.bookingId);
        res.status(200).json({ success: true, message: "Stripe Checkout session created", data: result });
    } catch (error) {
        next(error);
    }
};

const handleWebhook = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!Buffer.isBuffer(req.body)) throw new AppError(400, "Stripe webhook requires the raw request body");
        const signature = req.header("stripe-signature");
        if (!signature) throw new AppError(400, "Stripe signature header is required");
        const result = await PaymentService.handleStripeWebhook(req.body, signature);
        res.status(200).json({ success: true, ...result });
    } catch (error) {
        next(error);
    }
};

const listPayments = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await PaymentService.getPaymentsForUser(res.locals.authUserId, res.locals.authUserRole);
        res.status(200).json({ success: true, message: "Payments fetched successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const downloadInvoice = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const bookingId = Array.isArray(req.params.bookingId) ? req.params.bookingId[0] : req.params.bookingId;
        const { buffer, filename } = await PaymentService.getInvoiceForBooking(
            bookingId,
            res.locals.authUserId,
            res.locals.authUserRole,
        );
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
        res.setHeader("Content-Length", String(buffer.length));
        res.status(200).send(buffer);
    } catch (error) {
        next(error);
    }
};

const getPayment = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const paymentId = Array.isArray(req.params.paymentId) ? req.params.paymentId[0] : req.params.paymentId;
        const result = await PaymentService.getPaymentForCustomer(paymentId, res.locals.authUserId);
        res.status(200).json({ success: true, message: "Payment fetched successfully", data: result });
    } catch (error) {
        next(error);
    }
};

export const PaymentController = { createCheckoutSession, handleWebhook, listPayments, downloadInvoice, getPayment };

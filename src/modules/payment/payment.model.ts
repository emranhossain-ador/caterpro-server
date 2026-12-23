import mongoose, { Schema } from "mongoose";
import type { IPayment, PaymentAttemptStatus } from "./payment.interface.js";

const paymentSchema = new Schema<IPayment>(
    {
        bookingId: {
            type: Schema.Types.ObjectId,
            ref: "Booking",
            required: true,
            index: true,
        },
        customerId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        bookingNumber: { type: String, required: true, trim: true },
        amount: { type: Number, required: true, min: 0 },
        /** Minor-unit total sent to Stripe (e.g. paisa for BDT). */
        amountMinor: { type: Number, required: true, min: 1, validate: Number.isInteger },
        currency: { type: String, required: true, lowercase: true, trim: true },
        status: {
            type: String,
            enum: ["PENDING", "PAID", "FAILED"] satisfies PaymentAttemptStatus[],
            default: "PENDING",
            required: true,
            index: true,
        },
        provider: { type: String, enum: ["stripe"], default: "stripe", required: true },
        activeBookingKey: { type: String },
        stripeCheckoutSessionId: { type: String },
        stripePaymentIntentId: { type: String },
        checkoutUrl: { type: String },
        paidAt: { type: Date },
        failureReason: { type: String, trim: true, maxlength: 500 },
        processedEventIds: { type: [String], default: [] },
    },
    { timestamps: true },
);

// A booking may have only one open attempt and at most one successful payment.
paymentSchema.index({ activeBookingKey: 1 }, { unique: true, sparse: true });
paymentSchema.index(
    { bookingId: 1, status: 1 },
    { unique: true, partialFilterExpression: { status: "PAID" } },
);
paymentSchema.index({ stripeCheckoutSessionId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ stripePaymentIntentId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ customerId: 1, createdAt: -1 });

export const Payment = mongoose.model<IPayment>("Payment", paymentSchema);

import { Types } from "mongoose";

export type PaymentAttemptStatus = "PENDING" | "PAID" | "FAILED";

export interface IPayment {
    bookingId: Types.ObjectId;
    customerId: Types.ObjectId;
    bookingNumber: string;
    amount: number;
    amountMinor: number;
    currency: string;
    status: PaymentAttemptStatus;
    provider: "stripe";
    /** Set while this booking has an open checkout; unset when the attempt ends. */
    activeBookingKey?: string;
    stripeCheckoutSessionId?: string;
    stripePaymentIntentId?: string;
    checkoutUrl?: string;
    paidAt?: Date;
    failureReason?: string;
    processedEventIds: string[];
    createdAt?: Date;
    updatedAt?: Date;
}

export interface IPaymentSummary {
    paymentId: string;
    bookingId: string;
    bookingNumber: string;
    customerId: string;
    customerName: string;
    managerId: string;
    managerName: string;
    packageName: string;
    eventDate: Date;
    amount: number;
    currency: string;
    status: PaymentAttemptStatus;
    provider: "stripe";
    transactionId?: string;
    paidAt?: Date;
    createdAt?: Date;
}

export interface IPublicPayment {
    _id: Types.ObjectId;
    bookingId: Types.ObjectId;
    bookingNumber: string;
    amount: number;
    currency: string;
    status: PaymentAttemptStatus;
    stripePaymentIntentId?: string;
    paidAt?: Date;
    createdAt?: Date;
}

import type Stripe from "stripe";
import AppError from "../../errors/AppError.js";

/** Verifies Stripe's signature against the exact raw body bytes before parsing the event. */
export const verifyStripeWebhookSignature = (
    stripe: Stripe,
    rawBody: Buffer,
    signature: string,
    secret: string,
): Stripe.Event => {
    try {
        return stripe.webhooks.constructEvent(rawBody, signature, secret);
    } catch {
        throw new AppError(400, "Invalid Stripe webhook signature");
    }
};

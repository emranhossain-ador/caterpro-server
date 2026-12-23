import Stripe from "stripe";
import AppError from "../../errors/AppError.js";
import { verifyStripeWebhookSignature } from "./stripe-webhook-signature.js";

let stripeClient: Stripe | null = null;

const getStripe = (): Stripe => {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    if (!secretKey) {
        throw new AppError(503, "Stripe payments are not configured");
    }
    if (!stripeClient) stripeClient = new Stripe(secretKey);
    return stripeClient;
};

export const StripeGateway = {
    isConfigured: (): boolean => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET),

    createCheckoutSession: (
        params: Stripe.Checkout.SessionCreateParams,
        idempotencyKey: string,
    ): Promise<Stripe.Checkout.Session> => getStripe().checkout.sessions.create(params, { idempotencyKey }),

    retrieveCheckoutSession: (sessionId: string): Promise<Stripe.Checkout.Session> =>
        getStripe().checkout.sessions.retrieve(sessionId),

    retrievePaymentIntent: (paymentIntentId: string): Promise<Stripe.PaymentIntent> =>
        getStripe().paymentIntents.retrieve(paymentIntentId),

    verifyWebhook: (rawBody: Buffer, signature: string): Stripe.Event => {
        const secret = process.env.STRIPE_WEBHOOK_SECRET;
        if (!secret) {
            throw new AppError(503, "Stripe webhook verification is not configured");
        }
        return verifyStripeWebhookSignature(getStripe(), rawBody, signature, secret);
    },
};

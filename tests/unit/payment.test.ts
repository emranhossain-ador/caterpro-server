import assert from "node:assert/strict";
import test from "node:test";
import Stripe from "stripe";
import { BookingStatus, PaymentStatus } from "../../src/modules/booking/booking.interface.js";
import { isBookingPaymentEligible, toMinorUnits } from "../../src/modules/payment/payment.rules.js";
import { verifyStripeWebhookSignature } from "../../src/modules/payment/stripe-webhook-signature.js";

test("only completed unpaid bookings are eligible for payment", () => {
    for (const bookingStatus of [
        BookingStatus.PENDING,
        BookingStatus.CONFIRMED,
        BookingStatus.PREPARATION,
        BookingStatus.IN_PROGRESS,
        BookingStatus.CANCELLED,
        BookingStatus.REJECTED,
    ]) {
        assert.equal(isBookingPaymentEligible({ bookingStatus, paymentStatus: PaymentStatus.UNPAID }), false, bookingStatus);
    }
    assert.equal(isBookingPaymentEligible({ bookingStatus: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.UNPAID }), true);
    assert.equal(isBookingPaymentEligible({ bookingStatus: BookingStatus.COMPLETED, paymentStatus: PaymentStatus.PAID }), false);
});

test("payment amounts are converted to Stripe minor units using currency rules", () => {
    assert.equal(toMinorUnits(1250, "bdt"), 125000);
    assert.equal(toMinorUnits(12.34, "usd"), 1234);
    assert.equal(toMinorUnits(1500, "jpy"), 1500);
    assert.equal(toMinorUnits(1.234, "kwd"), 1234);
    assert.throws(() => toMinorUnits(0, "bdt"), /greater than zero/);
    assert.throws(() => toMinorUnits(Number.NaN, "bdt"), /greater than zero/);
});

test("an invalid Stripe webhook signature is rejected", () => {
    const stripe = new Stripe("sk_test_signature_verification_only");
    const payload = Buffer.from(JSON.stringify({ id: "evt_invalid", object: "event" }));
    const signature = stripe.webhooks.generateTestHeaderString({
        payload: payload.toString("utf8"),
        secret: "whsec_correct-secret",
    });
    assert.throws(
        () => verifyStripeWebhookSignature(stripe, payload, signature, "whsec_wrong-secret"),
        /Invalid Stripe webhook signature/,
    );
});

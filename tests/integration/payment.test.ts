import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import type Stripe from "stripe";
import { Booking, } from "../../src/modules/booking/booking.model.js";
import { BookingStatus, PaymentStatus } from "../../src/modules/booking/booking.interface.js";
import { ManagerProfile } from "../../src/modules/managerProfile/managerProfile.model.js";
import { Payment } from "../../src/modules/payment/payment.model.js";
import { PaymentService } from "../../src/modules/payment/payment.service.js";
import { StripeGateway } from "../../src/modules/payment/stripe.gateway.js";

const mongoUrl = process.env.TEST_MONGO_DB_URL;
const enabled = Boolean(mongoUrl);
const dbName = `caterpro_payment_test_${Date.now()}_${process.pid}`;
const testIf = enabled ? test : test.skip;
let sessionCounter = 0;
let currentSession: Stripe.Checkout.Session | null = null;
let currentEvent: Stripe.Event | null = null;
const originalGateway = {
    isConfigured: StripeGateway.isConfigured,
    createCheckoutSession: StripeGateway.createCheckoutSession,
    retrieveCheckoutSession: StripeGateway.retrieveCheckoutSession,
    verifyWebhook: StripeGateway.verifyWebhook,
};

if (enabled) {
    before(async () => {
        await mongoose.connect(mongoUrl as string, { dbName });
        await Promise.all([Booking.init(), Payment.init()]);
        StripeGateway.isConfigured = () => true;
        StripeGateway.createCheckoutSession = (async (params: Stripe.Checkout.SessionCreateParams) => {
            sessionCounter += 1;
            const item = params.line_items?.[0];
            currentSession = {
                id: `cs_test_${sessionCounter}`,
                object: "checkout.session",
                url: `https://checkout.stripe.com/c/pay/cs_test_${sessionCounter}`,
                status: "open",
                payment_status: "unpaid",
                mode: "payment",
                client_reference_id: params.client_reference_id ?? null,
                metadata: params.metadata ?? null,
                amount_total: item?.price_data?.unit_amount ?? 0,
                currency: item?.price_data?.currency ?? "bdt",
                payment_intent: null,
            } as Stripe.Checkout.Session;
            return currentSession;
        }) as typeof StripeGateway.createCheckoutSession;
        StripeGateway.retrieveCheckoutSession = (async (sessionId: string) => {
            if (!currentSession || currentSession.id !== sessionId) throw new Error("Unknown test session");
            return currentSession;
        }) as typeof StripeGateway.retrieveCheckoutSession;
        StripeGateway.verifyWebhook = (() => {
            if (!currentEvent) throw new Error("No test webhook configured");
            return currentEvent;
        }) as typeof StripeGateway.verifyWebhook;
    });

    after(async () => {
        StripeGateway.isConfigured = originalGateway.isConfigured;
        StripeGateway.createCheckoutSession = originalGateway.createCheckoutSession;
        StripeGateway.retrieveCheckoutSession = originalGateway.retrieveCheckoutSession;
        StripeGateway.verifyWebhook = originalGateway.verifyWebhook;
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
}

const newCustomerId = () => new mongoose.Types.ObjectId().toString();

const makeBooking = async (bookingStatus: BookingStatus = BookingStatus.COMPLETED, customerId = newCustomerId()) => {
    const booking = await Booking.create({
        bookingNumber: `BK-PAY-${randomUUID()}`,
        customerId,
        managerId: new mongoose.Types.ObjectId(),
        packageId: new mongoose.Types.ObjectId(),
        packageSnapshot: {
            name: "Payment test package",
            images: [],
            menuItems: [],
        },
        eventType: "Wedding",
        eventDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
        eventTime: "17:00",
        eventEndTime: "22:00",
        guestCount: 20,
        eventLocation: "Dhaka",
        contactInformation: { name: "Payment Test Customer", phone: "01700000000", email: "customer@example.test" },
        pricePerPerson: 1250,
        totalAmount: 25000,
        bookingStatus,
        paymentStatus: PaymentStatus.UNPAID,
    });
    return { booking, customerId };
};

const createAttempt = async (bookingId: string, customerId: string) =>
    PaymentService.createCheckoutSession(customerId, bookingId);

const sendEvent = async (type: string, session: Stripe.Checkout.Session, eventId = `evt_${randomUUID()}`) => {
    currentEvent = {
        id: eventId,
        object: "event",
        api_version: "2025-01-27.acacia",
        created: Math.floor(Date.now() / 1000),
        data: { object: session },
        livemode: false,
        pending_webhooks: 1,
        request: null,
        type,
    } as Stripe.Event;
    return PaymentService.handleStripeWebhook(Buffer.from("signed test payload"), "test-signature");
};

testIf("pending and confirmed bookings cannot create a payment session", async () => {
    for (const status of [BookingStatus.PENDING, BookingStatus.CONFIRMED]) {
        const { booking, customerId } = await makeBooking(status);
        await assert.rejects(() => createAttempt(String(booking._id), customerId), /only after the booking is completed/i);
    }
});

testIf("completed unpaid booking can create Checkout using the saved total and reuses an open attempt", async () => {
    const { booking, customerId } = await makeBooking();
    const first = await createAttempt(String(booking._id), customerId);
    const second = await createAttempt(String(booking._id), customerId);

    assert.equal(first.url, second.url);
    assert.equal(sessionCounter, 1);
    assert.equal(currentSession?.amount_total, 2_500_000); // 25,000 BDT = 2,500,000 paisa.
    assert.equal(await Payment.countDocuments({ bookingId: booking._id, status: "PENDING" }), 1);
});

testIf("another customer cannot create a Checkout session for the booking", async () => {
    const { booking } = await makeBooking();
    await assert.rejects(() => createAttempt(String(booking._id), newCustomerId()), /Booking not found/);
});

testIf("successful verified Checkout webhook marks the payment and booking paid", async () => {
    const { booking, customerId } = await makeBooking();
    const checkout = await createAttempt(String(booking._id), customerId);
    assert.ok(currentSession);
    currentSession = {
        ...currentSession!,
        status: "complete",
        payment_status: "paid",
        payment_intent: "pi_test_success",
    };

    await sendEvent("checkout.session.completed", currentSession);

    const savedBooking = await Booking.findById(booking._id);
    const savedPayment = await Payment.findById(checkout.paymentId);
    assert.equal(savedBooking?.paymentStatus, PaymentStatus.PAID);
    assert.equal(savedBooking?.paymentTransactionId, "pi_test_success");
    assert.ok(savedBooking?.paidAt);
    assert.equal(String(savedBooking?.paymentRecordId), checkout.paymentId);
    assert.equal(savedPayment?.status, "PAID");
    assert.equal(savedPayment?.stripePaymentIntentId, "pi_test_success");
});

testIf("payment status lookup reconciles a paid Stripe session when webhook delivery is delayed", async () => {
    const { booking, customerId } = await makeBooking();
    const checkout = await createAttempt(String(booking._id), customerId);
    assert.ok(currentSession);
    currentSession = {
        ...currentSession!,
        status: "complete",
        payment_status: "paid",
        payment_intent: "pi_test_reconciled",
    };

    const result = await PaymentService.getPaymentForCustomer(checkout.paymentId, customerId);
    const savedBooking = await Booking.findById(booking._id);
    assert.equal(result.status, "PAID");
    assert.equal(result.stripePaymentIntentId, "pi_test_reconciled");
    assert.equal(savedBooking?.paymentStatus, PaymentStatus.PAID);
    assert.equal(savedBooking?.paymentTransactionId, "pi_test_reconciled");
});

testIf("failed Checkout webhook leaves the booking unpaid and releases the attempt", async () => {
    const { booking, customerId } = await makeBooking();
    const checkout = await createAttempt(String(booking._id), customerId);
    assert.ok(currentSession);

    await sendEvent("checkout.session.async_payment_failed", currentSession);

    const savedBooking = await Booking.findById(booking._id);
    const savedPayment = await Payment.findById(checkout.paymentId);
    assert.equal(savedBooking?.paymentStatus, PaymentStatus.UNPAID);
    assert.equal(savedPayment?.status, "FAILED");
    assert.equal(savedPayment?.activeBookingKey, undefined);
});

testIf("a paid booking cannot start another checkout, and repeated webhook events are idempotent", async () => {
    const { booking, customerId } = await makeBooking();
    const checkout = await createAttempt(String(booking._id), customerId);
    assert.ok(currentSession);
    currentSession = {
        ...currentSession!,
        status: "complete",
        payment_status: "paid",
        payment_intent: "pi_test_idempotent",
    };
    const eventId = `evt_${randomUUID()}`;

    await sendEvent("checkout.session.completed", currentSession, eventId);
    await sendEvent("checkout.session.completed", currentSession, eventId);

    assert.equal(await Payment.countDocuments({ bookingId: booking._id, status: "PAID" }), 1);
    assert.equal((await Payment.findById(checkout.paymentId))?.processedEventIds.filter((id) => id === eventId).length, 1);
    await assert.rejects(() => createAttempt(String(booking._id), customerId), /already been paid/i);
});

testIf("PDF invoice is limited to the paying customer, assigned manager, and admin", async () => {
    const { booking, customerId } = await makeBooking();
    await assert.rejects(
        () => PaymentService.getInvoiceForBooking(String(booking._id), customerId, "customer"),
        /invoice is available only after/i,
    );

    const checkout = await createAttempt(String(booking._id), customerId);
    const paidAt = new Date();
    const manager = await ManagerProfile.create({ userId: new mongoose.Types.ObjectId(), businessName: "Invoice Manager" });
    const otherManager = await ManagerProfile.create({ userId: new mongoose.Types.ObjectId(), businessName: "Other Manager" });
    await Payment.updateOne(
        { _id: checkout.paymentId },
        { $set: { status: "PAID", stripePaymentIntentId: "pi_invoice_test", paidAt }, $unset: { activeBookingKey: "" } },
    );
    await Booking.updateOne(
        { _id: booking._id },
        { $set: { paymentStatus: PaymentStatus.PAID, paymentRecordId: checkout.paymentId, paymentTransactionId: "pi_invoice_test", paidAt, managerId: manager._id } },
    );

    const ownerInvoice = await PaymentService.getInvoiceForBooking(String(booking._id), customerId, "customer");
    assert.equal(ownerInvoice.buffer.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.match(ownerInvoice.filename, /\.pdf$/);

    assert.equal((await PaymentService.getInvoiceForBooking(String(booking._id), String(manager.userId), "manager")).buffer.subarray(0, 5).toString("latin1"), "%PDF-");
    assert.equal((await PaymentService.getInvoiceForBooking(String(booking._id), newCustomerId(), "admin")).buffer.subarray(0, 5).toString("latin1"), "%PDF-");

    await assert.rejects(
        () => PaymentService.getInvoiceForBooking(String(booking._id), newCustomerId(), "customer"),
        /Booking not found/,
    );
    await assert.rejects(
        () => PaymentService.getInvoiceForBooking(String(booking._id), String(otherManager.userId), "manager"),
        /Booking not found/,
    );
});

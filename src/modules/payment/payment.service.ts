import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { Booking } from "../booking/booking.model.js";
import { BookingStatus, PaymentStatus } from "../booking/booking.interface.js";
import { ManagerProfile } from "../managerProfile/managerProfile.model.js";
import { Payment } from "./payment.model.js";
import { StripeGateway } from "./stripe.gateway.js";
import { isBookingPaymentEligible, toMinorUnits } from "./payment.rules.js";
import { buildInvoicePdf } from "./invoice.pdf.js";
import { notifyBookingEvent } from "../notification/notification.service.js";
import type Stripe from "stripe";
import type { IPaymentSummary } from "./payment.interface.js";

const CHECKOUT_HOLD_SECONDS = 23 * 60 * 60;
const PENDING_CREATION_TIMEOUT_MS = 2 * 60 * 1000;

const isDuplicateKey = (error: unknown): boolean =>
    !!error && typeof error === "object" && "code" in error && error.code === 11000;

const isTransactionUnsupported = (error: unknown): boolean => {
    if (!error || typeof error !== "object") return false;
    const message = "message" in error && typeof error.message === "string" ? error.message : "";
    const code = "code" in error ? error.code : undefined;
    return code === 20
        || code === 303
        || code === "IllegalOperation"
        || /Transaction numbers are only allowed|replica set|Transaction API is not supported/i.test(message);
};

const runWithTransaction = async <T>(work: (session?: mongoose.ClientSession) => Promise<T>): Promise<T> => {
    const session = await mongoose.startSession();
    try {
        let result: T | undefined;
        await session.withTransaction(async () => {
            result = await work(session);
        });
        if (result === undefined) throw new AppError(500, "Payment transaction did not complete");
        return result;
    } catch (error) {
        if (isTransactionUnsupported(error)) return work();
        throw error;
    } finally {
        await session.endSession();
    }
};

const assertBookingEligible = (booking: { bookingStatus: BookingStatus; paymentStatus: PaymentStatus }) => {
    if (isBookingPaymentEligible(booking)) return;
    if (booking.bookingStatus !== BookingStatus.COMPLETED) {
        throw new AppError(409, "Payment is available only after the booking is completed");
    }
    throw new AppError(409, "This booking has already been paid");
};

const markAttemptFailed = async (paymentId: mongoose.Types.ObjectId, reason: string, eventId?: string) => {
    await Payment.updateOne(
        { _id: paymentId, status: "PENDING" },
        {
            $set: { status: "FAILED", failureReason: reason.slice(0, 500) },
            $unset: { activeBookingKey: "" },
            ...(eventId ? { $addToSet: { processedEventIds: eventId } } : {}),
        },
    );
};

const getOpenAttemptUrl = async (payment: {
    _id: mongoose.Types.ObjectId;
    stripeCheckoutSessionId?: string;
    checkoutUrl?: string;
    createdAt?: Date;
}) => {
    if (!payment.stripeCheckoutSessionId) {
        if (payment.createdAt && Date.now() - payment.createdAt.getTime() > PENDING_CREATION_TIMEOUT_MS) {
            await markAttemptFailed(payment._id, "Checkout session creation timed out");
            return null;
        }
        throw new AppError(409, "A checkout attempt for this booking is already being created. Please retry shortly.");
    }
    const session = await StripeGateway.retrieveCheckoutSession(payment.stripeCheckoutSessionId);
    if (session.status === "open" && session.url) {
        await Payment.updateOne({ _id: payment._id, status: "PENDING" }, { $set: { checkoutUrl: session.url } });
        return { paymentId: String(payment._id), checkoutSessionId: session.id, url: session.url };
    }
    if (session.status === "expired") {
        await markAttemptFailed(payment._id, "Stripe Checkout session expired");
        return null;
    }
    throw new AppError(409, "Payment is being confirmed. Refresh the booking before retrying.");
};

const createCheckoutSession = async (customerId: string, bookingId: unknown) => {
    if (typeof bookingId !== "string" || !mongoose.isValidObjectId(bookingId)) {
        throw new AppError(400, "A valid bookingId is required");
    }
    if (!StripeGateway.isConfigured()) {
        throw new AppError(503, "Stripe payments are not configured");
    }

    const booking = await Booking.findOne({ _id: bookingId, customerId });
    if (!booking) throw new AppError(404, "Booking not found");
    assertBookingEligible(booking);

    const currency = (process.env.STRIPE_CURRENCY ?? "bdt").toLowerCase();
    const amountMinor = toMinorUnits(booking.totalAmount, currency);
    const bookingIdString = String(booking._id);
    const existing = await Payment.findOne({ bookingId: booking._id, status: "PENDING", customerId });
    if (existing) {
        const existingUrl = await getOpenAttemptUrl(existing);
        if (existingUrl) return existingUrl;
    }

    let payment: InstanceType<typeof Payment>;
    try {
        payment = await Payment.create({
            bookingId: booking._id,
            customerId: booking.customerId,
            bookingNumber: booking.bookingNumber,
            amount: booking.totalAmount,
            amountMinor,
            currency,
            status: "PENDING",
            provider: "stripe",
            activeBookingKey: bookingIdString,
            processedEventIds: [],
        });
    } catch (error) {
        if (isDuplicateKey(error)) {
            const pending = await Payment.findOne({ bookingId: booking._id, status: "PENDING", customerId });
            if (pending) {
                const pendingUrl = await getOpenAttemptUrl(pending);
                if (pendingUrl) return pendingUrl;
            }
            throw new AppError(409, "A payment attempt for this booking is already active");
        }
        throw error;
    }

    try {
        const baseUrl = (process.env.WEB_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
        const session = await StripeGateway.createCheckoutSession({
            mode: "payment",
            client_reference_id: bookingIdString,
            customer_email: booking.contactInformation.email || undefined,
            line_items: [{
                quantity: 1,
                price_data: {
                    currency,
                    unit_amount: amountMinor,
                    product_data: {
                        name: `CaterPro booking ${booking.bookingNumber}`,
                        description: `${booking.packageSnapshot.name} · full booking payment`,
                    },
                },
            }],
            metadata: {
                paymentId: String(payment._id),
                bookingId: bookingIdString,
                customerId,
            },
            payment_intent_data: {
                metadata: {
                    paymentId: String(payment._id),
                    bookingId: bookingIdString,
                    customerId,
                },
            },
            success_url: `${baseUrl}/payment/result/${payment._id}?session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${baseUrl}/payment/${bookingId}?cancelled=1`,
            expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_HOLD_SECONDS,
        }, String(payment._id));

        if (!session.url) throw new AppError(502, "Stripe did not return a checkout URL");
        await Payment.updateOne(
            { _id: payment._id, status: "PENDING" },
            { $set: { stripeCheckoutSessionId: session.id, checkoutUrl: session.url } },
        );
        return { paymentId: String(payment._id), checkoutSessionId: session.id, url: session.url };
    } catch (error) {
        await markAttemptFailed(payment._id, error instanceof Error ? error.message : "Unable to create Stripe Checkout session");
        throw error instanceof AppError ? error : new AppError(502, "Unable to create a Stripe Checkout session");
    }
};

const paymentReferencesFromSession = (session: Stripe.Checkout.Session) => {
    const paymentId = session.metadata?.paymentId;
    const bookingId = session.metadata?.bookingId;
    const customerId = session.metadata?.customerId;
    if (
        !paymentId || !bookingId || !customerId
        || !mongoose.isValidObjectId(paymentId)
        || !mongoose.isValidObjectId(bookingId)
        || !mongoose.isValidObjectId(customerId)
        || session.client_reference_id !== bookingId
        || session.mode !== "payment"
    ) {
        throw new AppError(400, "Stripe Checkout session references are invalid");
    }
    return { paymentId, bookingId, customerId };
};

const processPaidCheckout = async (
    event: Stripe.Event,
    eventSession: Stripe.Checkout.Session,
    verifiedSession?: Stripe.Checkout.Session,
) => {
    // Fetch the canonical Stripe session instead of trusting redirect/query data.
    const session = verifiedSession ?? await StripeGateway.retrieveCheckoutSession(eventSession.id);
    const references = paymentReferencesFromSession(session);
    const paymentIntentId = typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id;
    if (
        session.status !== "complete"
        || session.payment_status !== "paid"
        || !paymentIntentId
    ) {
        throw new AppError(400, "Stripe Checkout session is not paid");
    }

    const payment = await Payment.findOne({
        _id: references.paymentId,
        bookingId: references.bookingId,
        customerId: references.customerId,
        stripeCheckoutSessionId: session.id,
    });
    if (!payment || session.amount_total !== payment.amountMinor || session.currency?.toLowerCase() !== payment.currency) {
        throw new AppError(400, "Stripe payment amount or reference does not match the booking");
    }

    const paidAt = new Date(event.created * 1000);
    const newlyPaid = await runWithTransaction(async (dbSession) => {
        const currentPayment = await Payment.findById(payment._id).session(dbSession ?? null);
        if (!currentPayment) throw new AppError(404, "Payment attempt not found");
        if (currentPayment.status === "FAILED") {
            throw new AppError(409, "A failed payment attempt cannot be marked successful");
        }

        const booking = await Booking.findOne({
            _id: references.bookingId,
            customerId: references.customerId,
        }).session(dbSession ?? null);
        if (!booking) throw new AppError(404, "Booking not found");
        if (toMinorUnits(booking.totalAmount, currentPayment.currency) !== currentPayment.amountMinor) {
            throw new AppError(409, "Stored booking total no longer matches the Stripe payment");
        }
        if (booking.paymentStatus === PaymentStatus.PAID && String(booking.paymentRecordId) !== String(currentPayment._id)) {
            throw new AppError(409, "This booking has already been paid by another payment attempt");
        }
        if (booking.bookingStatus !== BookingStatus.COMPLETED) {
            throw new AppError(409, "The booking is no longer eligible for payment");
        }

        const eventAlreadyProcessed = currentPayment.processedEventIds.includes(event.id);
        if (!eventAlreadyProcessed) {
            currentPayment.status = "PAID";
            currentPayment.stripePaymentIntentId = paymentIntentId;
            currentPayment.paidAt = currentPayment.paidAt ?? paidAt;
            currentPayment.activeBookingKey = undefined;
            currentPayment.processedEventIds.push(event.id);
            await currentPayment.save({ session: dbSession });
        } else if (currentPayment.status !== "PAID") {
            throw new AppError(409, "Payment webhook history is inconsistent");
        }

        booking.paymentStatus = PaymentStatus.PAID;
        booking.paymentRecordId = currentPayment._id;
        booking.paymentTransactionId = paymentIntentId;
        booking.paidAt = currentPayment.paidAt ?? paidAt;
        await booking.save({ session: dbSession });
        return !eventAlreadyProcessed;
    });

    // Notify once per payment; duplicate webhook deliveries return false above.
    if (newlyPaid) {
        const booking = await Booking.findById(references.bookingId)
            .select("customerId managerId bookingNumber packageSnapshot.name")
            .lean();
        if (booking) {
            await notifyBookingEvent({
                booking: {
                    _id: booking._id as mongoose.Types.ObjectId,
                    customerId: booking.customerId as mongoose.Types.ObjectId,
                    managerId: booking.managerId as mongoose.Types.ObjectId,
                },
                title: "Payment received",
                message: `${booking.packageSnapshot.name} · ${booking.bookingNumber}: ${payment.currency.toUpperCase()} ${payment.amount.toLocaleString("en-IN")} paid in full.`,
                type: "PAYMENT_RECEIVED",
                audience: ["customer", "manager"],
            });
        }
    }
};

const processFailedCheckout = async (event: Stripe.Event, eventSession: Stripe.Checkout.Session) => {
    const references = paymentReferencesFromSession(eventSession);
    const payment = await Payment.findOne({
        _id: references.paymentId,
        bookingId: references.bookingId,
        customerId: references.customerId,
        stripeCheckoutSessionId: eventSession.id,
        status: "PENDING",
    });
    if (!payment || payment.processedEventIds.includes(event.id)) return;
    const result = await Payment.updateOne(
        { _id: payment._id, status: "PENDING" },
        {
            $set: { status: "FAILED", failureReason: `Stripe Checkout ${event.type}` },
            $unset: { activeBookingKey: "" },
            $addToSet: { processedEventIds: event.id },
        },
    );
    if (result.modifiedCount) {
        const booking = await Booking.findById(payment.bookingId)
            .select("customerId managerId bookingNumber packageSnapshot.name")
            .lean();
        if (booking) {
            await notifyBookingEvent({
                booking: {
                    _id: booking._id as mongoose.Types.ObjectId,
                    customerId: booking.customerId as mongoose.Types.ObjectId,
                    managerId: booking.managerId as mongoose.Types.ObjectId,
                },
                title: "Payment failed",
                message: `${booking.packageSnapshot.name} · ${booking.bookingNumber}: the Stripe payment did not complete. You can retry from the booking.`,
                type: "PAYMENT_FAILED",
                audience: ["customer"],
            });
        }
    }
};

const handleStripeWebhook = async (rawBody: Buffer, signature: string) => {
    const event = StripeGateway.verifyWebhook(rawBody, signature);
    switch (event.type) {
        case "checkout.session.completed": {
            const session = event.data.object as Stripe.Checkout.Session;
            // Some Checkout payment methods complete asynchronously; only wait here.
            if (session.payment_status === "paid") await processPaidCheckout(event, session);
            break;
        }
        case "checkout.session.async_payment_succeeded":
            await processPaidCheckout(event, event.data.object as Stripe.Checkout.Session);
            break;
        case "checkout.session.expired":
        case "checkout.session.async_payment_failed":
            await processFailedCheckout(event, event.data.object as Stripe.Checkout.Session);
            break;
        default:
            // Acknowledge unrelated signed events; no payment state is changed.
            break;
    }
    return { received: true };
};

const createReconciliationEvent = (session: Stripe.Checkout.Session): Stripe.Event => ({
    id: `server-reconciliation:${session.id}`,
    object: "event",
    api_version: "2025-01-27.acacia",
    created: Math.floor(Date.now() / 1000),
    data: { object: session },
    livemode: Boolean(session.livemode),
    pending_webhooks: 0,
    request: null,
    type: "checkout.session.completed",
} as Stripe.Event);

const getPaymentForCustomer = async (paymentId: string, customerId: string) => {
    if (!mongoose.isValidObjectId(paymentId)) throw new AppError(400, "Invalid payment ID");
    let payment = await Payment.findOne({ _id: paymentId, customerId });
    if (!payment) throw new AppError(404, "Payment not found");

    // Webhooks remain the primary path. If Stripe's webhook delivery is delayed or
    // misconfigured, reconcile from Stripe's authenticated API—not from the browser
    // success redirect—so a completed card payment does not remain pending forever.
    if (payment.status === "PENDING" && payment.stripeCheckoutSessionId) {
        let session: Stripe.Checkout.Session | null = null;
        try {
            session = await StripeGateway.retrieveCheckoutSession(payment.stripeCheckoutSessionId);
        } catch {
            // A temporary Stripe API outage should not turn a pending payment into a failure.
        }

        if (session?.status === "complete" && session.payment_status === "paid") {
            await processPaidCheckout(createReconciliationEvent(session), session, session);
        } else if (session?.status === "complete" && session.payment_status === "unpaid") {
            // Delayed payment methods may complete Checkout before the PaymentIntent succeeds.
            const paymentIntentId = typeof session.payment_intent === "string"
                ? session.payment_intent
                : session.payment_intent?.id;
            if (paymentIntentId) {
                let intent: Stripe.PaymentIntent | null = null;
                try {
                    intent = await StripeGateway.retrievePaymentIntent(paymentIntentId);
                } catch {
                    // Stripe remains authoritative; a later poll or webhook can retry reconciliation.
                }
                if (
                    intent?.status === "succeeded"
                    && intent.amount_received === payment.amountMinor
                    && intent.currency.toLowerCase() === payment.currency
                ) {
                    const confirmedSession = { ...session, payment_status: "paid" as const };
                    await processPaidCheckout(createReconciliationEvent(confirmedSession), confirmedSession, confirmedSession);
                }
            }
        } else if (session?.status === "expired") {
            await markAttemptFailed(payment._id, "Stripe Checkout session expired");
        }

        payment = await Payment.findOne({ _id: paymentId, customerId });
        if (!payment) throw new AppError(404, "Payment not found");
    }

    return {
        _id: String(payment._id),
        bookingId: String(payment.bookingId),
        bookingNumber: payment.bookingNumber,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        stripePaymentIntentId: payment.stripePaymentIntentId,
        paidAt: payment.paidAt,
        createdAt: payment.createdAt,
    };
};

const getPaymentsForUser = async (userId: string, role: string): Promise<IPaymentSummary[]> => {
    let paymentFilter: Record<string, unknown> = {};
    if (role === "customer") {
        paymentFilter.customerId = userId;
    } else if (role === "manager") {
        const manager = await ManagerProfile.findOne({ userId }).select("_id").lean();
        if (!manager) return [];
        const managerBookings = await Booking.find({ managerId: manager._id }).select("_id").lean();
        if (!managerBookings.length) return [];
        paymentFilter.bookingId = { $in: managerBookings.map((booking) => booking._id) };
    } else if (role !== "admin") {
        throw new AppError(403, "You do not have permission to view payments");
    }

    const payments = await Payment.find(paymentFilter)
        .sort({ createdAt: -1 })
        .limit(1000)
        .lean();
    if (!payments.length) return [];

    const bookingIds = [...new Set(payments.map((payment) => String(payment.bookingId)))];
    const bookings = await Booking.find({ _id: { $in: bookingIds } })
        .select("bookingNumber customerId managerId contactInformation.name packageSnapshot.name eventDate")
        .lean();
    const bookingById = new Map(bookings.map((booking) => [String(booking._id), booking]));
    const managerIds = [...new Set(bookings.map((booking) => String(booking.managerId)))];
    const managers = await ManagerProfile.find({ _id: { $in: managerIds } }).select("businessName").lean();
    const managerNameById = new Map(managers.map((manager) => [String(manager._id), manager.businessName]));

    return payments.flatMap((payment): IPaymentSummary[] => {
        const booking = bookingById.get(String(payment.bookingId));
        if (!booking) return [];
        const managerId = String(booking.managerId);
        return [{
            paymentId: String(payment._id),
            bookingId: String(booking._id),
            bookingNumber: booking.bookingNumber,
            customerId: String(booking.customerId),
            customerName: booking.contactInformation.name,
            managerId,
            managerName: managerNameById.get(managerId) ?? managerId,
            packageName: booking.packageSnapshot.name,
            eventDate: booking.eventDate,
            amount: payment.amount,
            currency: payment.currency,
            status: payment.status,
            provider: payment.provider,
            transactionId: payment.stripePaymentIntentId,
            paidAt: payment.paidAt,
            createdAt: payment.createdAt,
        }];
    });
};

const getInvoiceForBooking = async (bookingId: string, userId: string, role: string) => {
    if (!mongoose.isValidObjectId(bookingId)) throw new AppError(400, "Invalid booking ID");
    const booking = await Booking.findById(bookingId);
    if (!booking) throw new AppError(404, "Booking not found");

    if (role === "customer") {
        if (String(booking.customerId) !== userId) throw new AppError(404, "Booking not found");
    } else if (role === "manager") {
        const manager = await ManagerProfile.findOne({ userId }).select("_id").lean();
        if (!manager || String(booking.managerId) !== String(manager._id)) throw new AppError(404, "Booking not found");
    } else if (role !== "admin") {
        throw new AppError(403, "You do not have permission to view this invoice");
    }

    if (booking.paymentStatus !== PaymentStatus.PAID) {
        throw new AppError(409, "An invoice is available only after the booking payment is completed");
    }
    const payment = booking.paymentRecordId
        ? await Payment.findById(booking.paymentRecordId)
        : await Payment.findOne({ bookingId: booking._id, status: "PAID" });
    if (!payment || payment.status !== "PAID") {
        throw new AppError(404, "No completed payment was found for this booking");
    }
    const paidAt = payment.paidAt ?? booking.paidAt;
    if (!paidAt) throw new AppError(409, "The payment date is not recorded for this booking");

    const buffer = await buildInvoicePdf({
        invoiceNumber: `INV-${booking.bookingNumber}`,
        bookingNumber: booking.bookingNumber,
        packageName: booking.packageSnapshot.name,
        customerName: booking.contactInformation.name,
        customerPhone: booking.contactInformation.phone,
        customerEmail: booking.contactInformation.email,
        eventType: booking.eventType,
        eventDate: booking.eventDate,
        eventTime: booking.eventTime,
        eventEndTime: booking.eventEndTime,
        venue: booking.eventLocation,
        guestCount: booking.guestCount,
        pricePerPerson: booking.pricePerPerson,
        totalAmount: booking.totalAmount,
        transactionId: payment.stripePaymentIntentId ?? booking.paymentTransactionId ?? "Not recorded",
        paidAt,
        currency: payment.currency,
    });
    return { buffer, filename: `caterpro-invoice-${booking.bookingNumber}.pdf` };
};

export const PaymentService = {
    createCheckoutSession,
    handleStripeWebhook,
    getPaymentForCustomer,
    getPaymentsForUser,
    getInvoiceForBooking,
};

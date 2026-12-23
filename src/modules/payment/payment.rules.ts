import { BookingStatus, PaymentStatus } from "../booking/booking.interface.js";
import AppError from "../../errors/AppError.js";

const ZERO_DECIMAL_CURRENCIES = new Set([
    "bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf",
]);
const THREE_DECIMAL_CURRENCIES = new Set(["bhd", "jod", "kwd", "omr", "tnd"]);

/** Stripe's minor unit varies by currency; BDT uses paisa (2 decimal places). */
export const toMinorUnits = (amount: number, currency: string): number => {
    if (!Number.isFinite(amount) || amount <= 0) {
        throw new AppError(400, "Booking amount must be greater than zero");
    }
    const normalizedCurrency = currency.toLowerCase();
    const factor = ZERO_DECIMAL_CURRENCIES.has(normalizedCurrency)
        ? 1
        : THREE_DECIMAL_CURRENCIES.has(normalizedCurrency) ? 1000 : 100;
    const minorAmount = Math.round(amount * factor);
    if (!Number.isSafeInteger(minorAmount) || minorAmount < 1) {
        throw new AppError(400, "Booking amount is outside Stripe's supported range");
    }
    return minorAmount;
};

export const isBookingPaymentEligible = (booking: {
    bookingStatus: BookingStatus;
    paymentStatus: PaymentStatus;
}) => booking.bookingStatus === BookingStatus.COMPLETED && booking.paymentStatus !== PaymentStatus.PAID;

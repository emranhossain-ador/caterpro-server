import AppError from "../../errors/AppError.js";
import { BookingStatus } from "./booking.interface.js";

/**
 * Pure availability / conflict-checking helpers.
 *
 * Event scheduling uses Asia/Dhaka as the business timezone: a date is always
 * handled as a "YYYY-MM-DD" calendar key and times as 24-hour "HH:MM" strings,
 * so no host timezone can shift an event into another day.
 */

/** Booking statuses that reserve a slot and therefore block conflicting requests. */
export const BLOCKING_BOOKING_STATUSES: BookingStatus[] = [
    BookingStatus.PENDING,
    BookingStatus.CONFIRMED,
    BookingStatus.PREPARATION,
    BookingStatus.IN_PROGRESS,
];

/** A PENDING booking temporarily reserves its slot for this long before it expires. */
export const PENDING_HOLD_HOURS = 48;
/** Legacy bookings without an eventEndTime are treated as 4-hour events. */
export const LEGACY_EVENT_DURATION_MINUTES = 4 * 60;
/** Default buffers (minutes) when a package does not specify its own. */
export const DEFAULT_BUFFER_MINUTES = 60;

export const AVAILABILITY_MESSAGES = {
    available: "This package is available for the selected date and time.",
    unavailable: "This package is already booked for the selected date and time. Please choose another date or time.",
    pastDate: "The selected date has already passed. Please choose an upcoming date.",
} as const;

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Today's calendar date in Asia/Dhaka as "YYYY-MM-DD" (en-CA yields ISO order). */
export const dhakaDateKey = (date: Date = new Date()): string => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
}).format(date);

/** Validates a "YYYY-MM-DD" date key and rejects impossible dates such as 2027-02-30. */
export const parseDateKey = (value: unknown, label: string): string => {
    if (typeof value !== "string" || !DATE_KEY_PATTERN.test(value)) {
        throw new AppError(400, `${label} must use YYYY-MM-DD format`);
    }
    const [year, month, day] = value.split("-").map(Number);
    const roundTrip = new Date(Date.UTC(year, month - 1, day));
    if (
        roundTrip.getUTCFullYear() !== year
        || roundTrip.getUTCMonth() !== month - 1
        || roundTrip.getUTCDate() !== day
    ) {
        throw new AppError(400, `Invalid ${label}`);
    }
    return value;
};

/** Validates a 24-hour "HH:MM" clock time. */
export const parseTime = (value: unknown, label: string): string => {
    if (typeof value !== "string" || !TIME_PATTERN.test(value)) {
        throw new AppError(400, `${label} must use 24-hour HH:MM format`);
    }
    return value;
};

export const timeToMinutes = (time: string): number => {
    const [hours, minutes] = time.split(":").map(Number);
    return hours * 60 + minutes;
};

/** The calendar-day window (UTC midnight bounds) of an event date key. */
export const dateKeyBounds = (dateKey: string): { start: Date; end: Date } => {
    const start = new Date(`${dateKey}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    return { start, end };
};

export type ConflictBuffers = { preparation: number; cleanup: number };

export const packageBuffers = (pkg: {
    preparationBufferMinutes?: number | null;
    cleanupBufferMinutes?: number | null;
}): ConflictBuffers => ({
    preparation: Number.isInteger(pkg.preparationBufferMinutes)
        ? (pkg.preparationBufferMinutes as number)
        : DEFAULT_BUFFER_MINUTES,
    cleanup: Number.isInteger(pkg.cleanupBufferMinutes)
        ? (pkg.cleanupBufferMinutes as number)
        : DEFAULT_BUFFER_MINUTES,
});

/** The minimum booking shape needed to evaluate a conflict. */
export type BookedWindow = {
    eventTime: string;
    eventEndTime?: string | null;
};

/** Start/end minutes of a booking, or null when its legacy time cannot be parsed. */
export const bookingMinutes = (booking: BookedWindow): { start: number; end: number } | null => {
    const start = timeToMinutes(booking.eventTime);
    if (Number.isNaN(start)) return null;
    const end = booking.eventEndTime
        ? timeToMinutes(booking.eventEndTime)
        : start + LEGACY_EVENT_DURATION_MINUTES;
    if (Number.isNaN(end) || end <= start) return null;
    return { start, end };
};

/**
 * Core window overlap with buffers.
 *
 * Busy window of a booking = [start - preparationBuffer, end + cleanupBuffer].
 * A preparation buffer is needed before an event and a cleanup buffer after it,
 * so a same-day booking is only allowed when the gap between the events can fit
 * both the previous cleanup and the next preparation.
 *
 * Values are minutes relative to the requested event day, so a booking on the
 * previous day can be expressed with negative minutes (23:30 → -30).
 */
export const hasWindowConflict = (
    existingStart: number,
    existingEnd: number,
    requestedStart: number,
    requestedEnd: number,
    buffers: ConflictBuffers,
): boolean => {
    const existingBusyStart = existingStart - buffers.preparation;
    const existingBusyEnd = existingEnd + buffers.cleanup;
    const requestedBusyStart = requestedStart - buffers.preparation;
    const requestedBusyEnd = requestedEnd + buffers.cleanup;
    return existingBusyStart < requestedBusyEnd && existingBusyEnd > requestedBusyStart;
};

/**
 * Whether an existing booking reserves time that overlaps the requested slot.
 * Unparseable legacy times block conservatively.
 */
export const hasTimeConflict = (
    existing: BookedWindow,
    requestedStart: number,
    requestedEnd: number,
    buffers: ConflictBuffers,
): boolean => {
    const window = bookingMinutes(existing);
    if (!window) return true;
    return hasWindowConflict(window.start, window.end, requestedStart, requestedEnd, buffers);
};

/** Returns the first candidate booking that conflicts with the requested slot, if any. */
export const findConflict = <T extends BookedWindow>(
    candidates: T[],
    requestedStart: number,
    requestedEnd: number,
    buffers: ConflictBuffers,
): T | undefined => candidates.find((booking) => hasTimeConflict(booking, requestedStart, requestedEnd, buffers));

import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { Category } from "../category/category.model.js";
import { CateringPackage } from "../cateringPackage/cateringPackage.model.js";
import { ManagerProfile } from "../managerProfile/managerProfile.model.js";
import { MenuItem } from "../menuItem/menuItem.model.js";
import {
    BookingIssueStatus,
    BookingStatus,
    IAdminBookingFilters,
    IAdminReviewBookingInput,
    IAvailabilityResult,
    ICreateBookingInput,
    IHandleBookingIssueInput,
    IReportBookingIssueInput,
    IUpdateBookingStatusInput,
    PaymentStatus,
} from "./booking.interface.js";
import {
    AVAILABILITY_MESSAGES,
    BLOCKING_BOOKING_STATUSES,
    PENDING_HOLD_HOURS,
    dateKeyBounds,
    dhakaDateKey,
    bookingMinutes,
    hasWindowConflict,
    packageBuffers,
    parseDateKey,
    parseTime,
    timeToMinutes,
    type ConflictBuffers,
} from "./availability.js";
import { Booking } from "./booking.model.js";
import { SlotLock } from "./slotLock.model.js";
import { notifyBookingEvent } from "../notification/notification.service.js";
import type { NotificationType } from "../notification/notification.interface.js";

const generateBookingNumber = (): string =>
    `BK-${Date.now()}-${randomBytes(5).toString("hex").toUpperCase()}`;

const assertAllowedFields = (payload: unknown, allowed: string[], label: string): void => {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new AppError(400, `A valid ${label} payload is required`);
    }
    const unexpected = Object.keys(payload).find((key) => !allowed.includes(key));
    if (unexpected) {
        throw new AppError(400, `Unsupported ${label} field: ${unexpected}`);
    }
};

const requiredText = (value: unknown, label: string, maxLength: number): string => {
    if (typeof value !== "string") throw new AppError(400, `${label} is required`);
    const cleaned = value.trim();
    if (!cleaned) throw new AppError(400, `${label} is required`);
    if (cleaned.length > maxLength) throw new AppError(400, `${label} must be ${maxLength} characters or fewer`);
    return cleaned;
};

const optionalText = (value: unknown, label: string, maxLength: number): string | undefined => {
    if (value === undefined) return undefined;
    if (typeof value !== "string") throw new AppError(400, `${label} must be text`);
    const cleaned = value.trim();
    if (cleaned.length > maxLength) throw new AppError(400, `${label} must be ${maxLength} characters or fewer`);
    return cleaned || undefined;
};

// ---------------------------------------------------------------------------
// Package availability / conflict checking
// ---------------------------------------------------------------------------

/** How long one request may hold the per-package/date slot lock. */
const SLOT_LOCK_TTL_MS = 60_000;
const SLOT_LOCK_ATTEMPTS = 6;
const SLOT_LOCK_RETRY_DELAY_MS = 100;

/**
 * Returns the blocking booking (if any) whose reserved window overlaps the requested
 * slot on the given date, once preparation/cleanup buffers are applied.
 */
const findConflictingBooking = async (
    packageId: string,
    dateKey: string,
    startTime: string,
    endTime: string,
    buffers: ConflictBuffers,
    session?: mongoose.ClientSession,
) => {
    const { start, end } = dateKeyBounds(dateKey);
    const requestedStart = timeToMinutes(startTime);
    const requestedEnd = timeToMinutes(endTime);
    // Neighbouring days are included because buffers can spill across midnight.
    const dayMs = 24 * 60 * 60 * 1000;
    const candidates = await Booking.find({
        packageId,
        eventDate: { $gte: new Date(start.getTime() - 2 * dayMs), $lt: new Date(end.getTime() + 2 * dayMs) },
        bookingStatus: { $in: BLOCKING_BOOKING_STATUSES },
    })
        .select("eventDate eventTime eventEndTime bookingStatus")
        .session(session ?? null)
        .lean();

    return candidates.find((booking) => {
        const window = bookingMinutes(booking);
        if (!window) return true; // Unparseable legacy time: block conservatively.
        const dayOffset = Math.round((new Date(booking.eventDate).getTime() - start.getTime()) / dayMs) * 24 * 60;
        return hasWindowConflict(
            window.start + dayOffset,
            window.end + dayOffset,
            requestedStart,
            requestedEnd,
            buffers,
        );
    });
};

/**
 * Cancels PENDING bookings whose reservation hold has expired so the slot is
 * released. Runs inside the slot lock so only one request does this at a time.
 */
const expireStalePendingHolds = async (packageId: string, dateKey: string, session?: mongoose.ClientSession) => {
    const { start } = dateKeyBounds(dateKey);
    const dayMs = 24 * 60 * 60 * 1000;
    const cutoff = new Date(Date.now() - PENDING_HOLD_HOURS * 60 * 60 * 1000);
    await Booking.updateMany(
        {
            packageId,
            eventDate: { $gte: new Date(start.getTime() - 2 * dayMs), $lt: new Date(start.getTime() + 3 * dayMs) },
            bookingStatus: BookingStatus.PENDING,
            createdAt: { $lt: cutoff },
        },
        {
            $set: { bookingStatus: BookingStatus.CANCELLED },
            $unset: { activeKey: "" },
            $push: {
                statusHistory: {
                    status: BookingStatus.CANCELLED,
                    changedBy: new mongoose.Types.ObjectId("000000000000000000000000"),
                    changedAt: new Date(),
                    note: `PENDING hold expired after ${PENDING_HOLD_HOURS} hours`,
                },
            },
        },
        { session },
    );
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const lockDateKeys = (dateKey: string): string[] => {
    const center = dateKeyBounds(dateKey).start;
    const dayMs = 24 * 60 * 60 * 1000;
    return [-2, -1, 0, 1, 2]
        .map((offset) => new Date(center.getTime() + offset * dayMs).toISOString().slice(0, 10))
        .sort();
};

/**
 * Acquires one package lock for every date that a 24h event and configured
 * preparation/cleanup buffers can touch. Keys are acquired in lexical order to
 * avoid deadlocks between requests whose date ranges overlap.
 */
const acquireSlotLocks = async (packageId: string, dateKey: string): Promise<{ owner: string; dates: string[] } | null> => {
    const owner = randomBytes(12).toString("hex");
    const dates = lockDateKeys(dateKey);
    const acquired: string[] = [];
    for (const date of dates) {
        try {
            const locked = await acquireSlotLock(packageId, date, owner);
            if (!locked) {
                await releaseSlotLocks(packageId, acquired, owner);
                return null;
            }
            acquired.push(date);
        } catch (error) {
            await releaseSlotLocks(packageId, acquired, owner);
            throw error;
        }
    }
    return { owner, dates };
};

/**
 * Acquires the per-package/per-date slot lock with an atomic upsert against the
 * unique { packageId, date } index.
 */
const acquireSlotLock = async (packageId: string, dateKey: string, owner: string): Promise<boolean> => {
    for (let attempt = 0; attempt < SLOT_LOCK_ATTEMPTS; attempt += 1) {
        const now = new Date();
        try {
            await SlotLock.findOneAndUpdate(
                {
                    packageId,
                    date: dateKey,
                    lockedUntil: { $lte: now },
                },
                {
                    $set: {
                        lockedBy: owner,
                        lockedUntil: new Date(now.getTime() + SLOT_LOCK_TTL_MS),
                    },
                },
                { upsert: true, new: true },
            );
            return true;
        } catch (error) {
            // 11000 = another request inserted/holds the lock first; retry shortly.
            if (error && typeof error === "object" && "code" in error && error.code === 11000) {
                await sleep(SLOT_LOCK_RETRY_DELAY_MS * (attempt + 1));
                continue;
            }
            throw error;
        }
    }
    return false;
};

/** Releases only our own lock(s), guarded by owner token. */
const releaseSlotLocks = async (packageId: string, dates: string[], owner: string): Promise<void> => {
    await Promise.all(dates.map(async (date) => {
        try {
            await SlotLock.deleteOne({ packageId, date, lockedBy: owner });
        } catch {
            // The TTL index reclaims the lock if this cleanup fails.
        }
    }));
};

const isTransactionUnsupported = (error: unknown): boolean => {
    if (!error || typeof error !== "object") return false;
    const message = "message" in error && typeof error.message === "string" ? error.message : "";
    const code = "code" in error ? error.code : undefined;
    return code === 20
        || code === 303
        || code === "IllegalOperation"
        || /Transaction numbers are only allowed|replica set|Transaction API is not supported/i.test(message);
};

/** Runs `work` in a MongoDB transaction, falling back to a plain run when transactions are unavailable. */
const runWithTransaction = async <T>(
    work: (session?: mongoose.ClientSession) => Promise<T>,
): Promise<T> => {
    const session = await mongoose.startSession();
    try {
        let result: T | undefined;
        await session.withTransaction(async () => {
            result = await work(session);
        });
        if (result === undefined) {
            throw new AppError(500, "Booking transaction did not complete");
        }
        return result;
    } catch (error) {
        if (isTransactionUnsupported(error)) return work();
        throw error;
    } finally {
        await session.endSession();
    }
};

const buildAdminBookingFilter = (filters: IAdminBookingFilters = {}): Record<string, unknown> => {
    const filter: Record<string, unknown> = {};

    const customerSearch = filters.customerSearch?.trim().slice(0, 100);
    if (customerSearch) {
        const escaped = customerSearch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter["contactInformation.name"] = { $regex: escaped, $options: "i" };
    }

    if (filters.managerId) {
        if (!mongoose.isValidObjectId(filters.managerId)) {
            throw new AppError(400, "Invalid managerId");
        }
        filter.managerId = filters.managerId;
    }

    if (filters.eventDate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(filters.eventDate)) {
            throw new AppError(400, "eventDate must use YYYY-MM-DD");
        }
        const start = new Date(`${filters.eventDate}T00:00:00.000Z`);
        if (Number.isNaN(start.getTime())) throw new AppError(400, "Invalid eventDate");
        const end = new Date(start);
        end.setUTCDate(end.getUTCDate() + 1);
        filter.eventDate = { $gte: start, $lt: end };
    }

    if (filters.paymentStatus) {
        if (!Object.values(PaymentStatus).includes(filters.paymentStatus as PaymentStatus)) {
            throw new AppError(400, "Invalid paymentStatus");
        }
        filter.paymentStatus = filters.paymentStatus;
    }

    if (filters.bookingStatus) {
        if (!Object.values(BookingStatus).includes(filters.bookingStatus as BookingStatus)) {
            throw new AppError(400, "Invalid bookingStatus");
        }
        filter.bookingStatus = filters.bookingStatus;
    }

    if (filters.issueStatus) {
        if (!Object.values(BookingIssueStatus).includes(filters.issueStatus as BookingIssueStatus)) {
            throw new AppError(400, "Invalid issueStatus");
        }
        filter["reportedIssue.status"] = filters.issueStatus;
    }

    if (filters.fraudulent !== undefined) {
        filter.isFlaggedFraudulent = filters.fraudulent;
    }

    return filter;
};

const createBooking = async (customerId: string, payload: ICreateBookingInput) => {
    assertAllowedFields(
        payload,
        ["packageId", "eventType", "eventDate", "eventTime", "eventEndTime", "guestCount", "eventLocation", "contactInformation", "specialInstructions"],
        "booking",
    );
    if (typeof payload.packageId !== "string" || !/^[a-f\d]{24}$/i.test(payload.packageId) || !mongoose.isValidObjectId(payload.packageId)) {
        throw new AppError(400, "A valid packageId is required");
    }
    if (!/^[a-f\d]{24}$/i.test(customerId) || !mongoose.isValidObjectId(customerId)) {
        throw new AppError(401, "A valid customer session is required");
    }
    const packageId = payload.packageId;

    const cateringPackage = await CateringPackage.findById(packageId);
    if (!cateringPackage) {
        throw new AppError(404, "Catering package not found");
    }
    if (cateringPackage.status !== "PUBLISHED") {
        throw new AppError(400, "Only published packages can be booked");
    }
    if (cateringPackage.availabilityStatus !== "AVAILABLE") {
        throw new AppError(400, "This package is not currently available");
    }

    if (!Number.isInteger(payload.guestCount) || payload.guestCount < 1) {
        throw new AppError(400, "guestCount must be a positive integer");
    }
    if (
        payload.guestCount < cateringPackage.minimumGuests
        || payload.guestCount > cateringPackage.maximumGuests
    ) {
        throw new AppError(
            400,
            `guestCount must be between ${cateringPackage.minimumGuests} and ${cateringPackage.maximumGuests}`,
        );
    }

    if (typeof payload.eventDate !== "string" || !payload.eventDate.trim()) {
        throw new AppError(400, "A valid eventDate is required");
    }
    const dateKey = parseDateKey(payload.eventDate, "eventDate");
    if (dateKey < dhakaDateKey()) {
        throw new AppError(400, "eventDate cannot be in the past");
    }
    const eventDate = new Date(`${dateKey}T00:00:00.000Z`);
    if (Number.isNaN(eventDate.getTime())) {
        throw new AppError(400, "A valid eventDate is required");
    }
    const eventType = requiredText(payload.eventType, "eventType", 100);
    const eventTime = parseTime(payload.eventTime, "eventTime");
    const eventEndTime = parseTime(payload.eventEndTime, "eventEndTime");
    if (timeToMinutes(eventEndTime) <= timeToMinutes(eventTime)) {
        throw new AppError(400, "eventEndTime must be after eventTime");
    }
    const eventLocation = requiredText(payload.eventLocation, "eventLocation", 300);
    assertAllowedFields(payload.contactInformation, ["name", "phone", "email"], "contactInformation");
    const contact = payload.contactInformation as unknown as { name?: unknown; phone?: unknown; email?: unknown };
    const contactName = requiredText(contact.name, "contact name", 120);
    const contactPhone = requiredText(contact.phone, "contact phone", 40);
    if (contact.email !== undefined && typeof contact.email !== "string") {
        throw new AppError(400, "contact email must be text");
    }
    const contactEmail = typeof contact.email === "string" && contact.email.trim()
        ? requiredText(contact.email, "contact email", 254)
        : undefined;
    if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
        throw new AppError(400, "A valid contact email is required");
    }
    if (payload.specialInstructions !== undefined && typeof payload.specialInstructions !== "string") {
        throw new AppError(400, "specialInstructions must be text");
    }
    const specialInstructions = payload.specialInstructions?.trim();
    if (specialInstructions && specialInstructions.length > 2000) {
        throw new AppError(400, "specialInstructions must be 2000 characters or fewer");
    }

    const [category, menuItems] = await Promise.all([
        Category.findById(cateringPackage.categoryId).select("name"),
        MenuItem.find({ _id: { $in: cateringPackage.menuItems ?? [] } }),
    ]);

    const packageSnapshot = {
        name: cateringPackage.name,
        description: cateringPackage.description,
        images: [...(cateringPackage.images ?? [])],
        categoryName: category?.name,
        pricePerPerson: cateringPackage.pricePerPerson,
        minimumGuests: cateringPackage.minimumGuests,
        maximumGuests: cateringPackage.maximumGuests,
        estimatedPreparationTime: cateringPackage.estimatedPreparationTime,
        menuItems: menuItems.map((item) => ({
            name: item.name,
            description: item.description,
            image: item.image,
            category: item.category,
        })),
    };
    const pricePerPerson = cateringPackage.pricePerPerson;
    const totalAmount = pricePerPerson * payload.guestCount;
    if (!Number.isFinite(totalAmount) || totalAmount < 0) {
        throw new AppError(400, "The booking total is outside the supported range");
    }
    const now = new Date();
    const buffers = packageBuffers(cateringPackage);

    // Serialize conflict checking and insertion across every potentially buffered
    // event day so simultaneous requests on adjacent dates cannot double-reserve.
    const slotLocks = await acquireSlotLocks(packageId, dateKey);
    if (!slotLocks) {
        throw new AppError(409, "This slot is being reserved by another customer. Please try again.");
    }
    let booking: InstanceType<typeof Booking> | null = null;
    try {
        booking = await runWithTransaction(async (session) => {
            // Release expired PENDING holds across the buffered date window before checking conflicts.
            await expireStalePendingHolds(packageId, dateKey, session);

            const conflict = await findConflictingBooking(packageId, dateKey, eventTime, eventEndTime, buffers, session);
            if (conflict) {
                throw new AppError(409, AVAILABILITY_MESSAGES.unavailable);
            }

            const [booking] = await Booking.create([{
                bookingNumber: generateBookingNumber(),
                customerId: new mongoose.Types.ObjectId(customerId),
                managerId: cateringPackage.managerId,
                packageId: cateringPackage._id,
                packageSnapshot,
                eventType,
                eventDate,
                eventTime,
                eventEndTime,
                guestCount: payload.guestCount,
                eventLocation,
                contactInformation: {
                    name: contactName,
                    phone: contactPhone,
                    email: contactEmail,
                },
                specialInstructions,
                pricePerPerson,
                totalAmount,
                bookingStatus: BookingStatus.PENDING,
                statusHistory: [{
                    status: BookingStatus.PENDING,
                    changedBy: new mongoose.Types.ObjectId(customerId),
                    changedAt: now,
                    note: "Booking request created",
                }],
            }], { session });
            return booking;
        });
    } finally {
        await releaseSlotLocks(packageId, slotLocks.dates, slotLocks.owner);
    }
    if (!booking) throw new AppError(500, "Booking creation did not complete");
    await notifyBookingEvent({
        booking,
        title: "New booking request",
        message: `${booking.packageSnapshot.name} for ${booking.contactInformation.name} on ${dateKey} (${eventTime} - ${eventEndTime}).`,
        type: "BOOKING_CREATED",
        audience: ["manager", "admin"],
    });
    return booking;
};

/**
 * Public availability check for a package slot. Re-validates the inputs and reports
 * whether the requested date/time can still be booked (authoritative conflict rules
 * are re-checked again inside createBooking under the slot lock).
 */
const checkPackageAvailability = async (
    packageId: string,
    rawDate: unknown,
    rawStartTime: unknown,
    rawEndTime: unknown,
): Promise<IAvailabilityResult> => {
    if (typeof packageId !== "string" || !mongoose.isValidObjectId(packageId)) {
        throw new AppError(400, "A valid packageId is required");
    }
    const dateKey = parseDateKey(rawDate, "date");
    const startTime = parseTime(rawStartTime, "startTime");
    const endTime = parseTime(rawEndTime, "endTime");
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
        throw new AppError(400, "endTime must be after startTime");
    }

    const cateringPackage = await CateringPackage.findById(packageId);
    if (!cateringPackage) {
        throw new AppError(404, "Catering package not found");
    }
    if (cateringPackage.status !== "PUBLISHED" || cateringPackage.availabilityStatus !== "AVAILABLE") {
        return { available: false, message: "This package is not currently available for booking." };
    }
    if (dateKey < dhakaDateKey()) {
        return { available: false, message: AVAILABILITY_MESSAGES.pastDate };
    }

    // Release expired PENDING holds so the check reflects the hold policy.
    await expireStalePendingHolds(packageId, dateKey);

    const conflict = await findConflictingBooking(
        packageId,
        dateKey,
        startTime,
        endTime,
        packageBuffers(cateringPackage),
    );
    if (conflict) {
        return { available: false, message: AVAILABILITY_MESSAGES.unavailable };
    }
    return { available: true, message: AVAILABILITY_MESSAGES.available };
};

const getPackageReservedSlots = async (packageId: string, rawDate: unknown) => {
    if (typeof packageId !== "string" || !mongoose.isValidObjectId(packageId)) {
        throw new AppError(400, "A valid packageId is required");
    }
    const dateKey = parseDateKey(rawDate, "date");
    if (!await CateringPackage.exists({ _id: packageId })) {
        throw new AppError(404, "Catering package not found");
    }

    // Expired PENDING holds must disappear from the customer-facing schedule too.
    await expireStalePendingHolds(packageId, dateKey);
    const { start, end } = dateKeyBounds(dateKey);
    const bookings = await Booking.find({
        packageId,
        eventDate: { $gte: start, $lt: end },
        bookingStatus: { $in: BLOCKING_BOOKING_STATUSES },
    })
        .select("eventTime eventEndTime bookingStatus")
        .sort({ eventTime: 1 })
        .lean();

    // Expose only reserved times/status—never customer details or booking IDs.
    return bookings.map((booking) => ({
        eventTime: booking.eventTime,
        eventEndTime: booking.eventEndTime || undefined,
        bookingStatus: booking.bookingStatus,
    }));
};

const getBookingsForUser = async (userId: string, role?: string, filters?: IAdminBookingFilters) => {
    if (role === "admin") {
        return Booking.find(buildAdminBookingFilter(filters))
            .sort({ createdAt: -1 })
            .exec();
    }

    const managerProfile = await ManagerProfile.findOne({ userId }).select("_id");
    const filter = managerProfile
        ? { $or: [
            { customerId: userId, hiddenFromCustomerAt: { $exists: false } },
            { managerId: managerProfile._id },
        ] }
        : { customerId: userId, hiddenFromCustomerAt: { $exists: false } };
    return Booking.find(filter).sort({ createdAt: -1 }).exec();
};

const getBookingByIdForUser = async (id: string, userId: string, role?: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
    }

    if (role === "admin") {
        const booking = await Booking.findById(id);
        if (!booking) {
            throw new AppError(404, "Booking not found");
        }
        return booking;
    }

    const managerProfile = await ManagerProfile.findOne({ userId }).select("_id");
    const accessFilter = managerProfile
        ? { $or: [
            { customerId: userId, hiddenFromCustomerAt: { $exists: false } },
            { managerId: managerProfile._id },
        ] }
        : { customerId: userId, hiddenFromCustomerAt: { $exists: false } };
    const booking = await Booking.findOne({
        _id: id,
        ...accessFilter,
    });
    if (!booking) {
        throw new AppError(404, "Booking not found");
    }
    return booking;
};

const updateBookingStatus = async (
    id: string,
    userId: string,
    payload: IUpdateBookingStatusInput,
) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
    }

    const managerProfile = await ManagerProfile.findOne({ userId }).select("_id");
    if (!managerProfile) {
        throw new AppError(403, "Only the assigned manager can update booking status");
    }

    const booking = await Booking.findOne({ _id: id, managerId: managerProfile._id });
    if (!booking) {
        throw new AppError(404, "Booking not found");
    }

    assertAllowedFields(payload, ["status", "note"], "booking status update");
    if (payload.note !== undefined && typeof payload.note !== "string") {
        throw new AppError(400, "Booking status note must be text");
    }
    const note = payload.note?.trim();
    if (note && note.length > 500) {
        throw new AppError(400, "Booking status note must be 500 characters or fewer");
    }

    const transitions: Partial<Record<BookingStatus, BookingStatus[]>> = {
        [BookingStatus.PENDING]: [BookingStatus.CONFIRMED, BookingStatus.REJECTED],
        [BookingStatus.CONFIRMED]: [BookingStatus.PREPARATION],
        [BookingStatus.PREPARATION]: [BookingStatus.IN_PROGRESS],
        [BookingStatus.IN_PROGRESS]: [BookingStatus.COMPLETED],
    };
    if (!Object.values(BookingStatus).includes(payload.status)) {
        throw new AppError(400, "Invalid booking status");
    }
    if (!transitions[booking.bookingStatus]?.includes(payload.status)) {
        throw new AppError(
            400,
            `Cannot change booking status from ${booking.bookingStatus} to ${payload.status}`,
        );
    }

    booking.bookingStatus = payload.status;
    if ([BookingStatus.REJECTED, BookingStatus.COMPLETED].includes(payload.status)) {
        booking.activeKey = undefined;
    }
    booking.statusHistory.push({
        status: payload.status,
        changedBy: new mongoose.Types.ObjectId(userId),
        changedAt: new Date(),
        note,
    });
    await booking.save();
    const statusNotices: Partial<Record<BookingStatus, { title: string; type: NotificationType }>> = {
        [BookingStatus.CONFIRMED]: { title: "Booking confirmed", type: "BOOKING_CONFIRMED" },
        [BookingStatus.REJECTED]: { title: "Booking rejected", type: "BOOKING_REJECTED" },
        [BookingStatus.PREPARATION]: { title: "Preparation started", type: "BOOKING_PREPARATION" },
        [BookingStatus.IN_PROGRESS]: { title: "Event in progress", type: "BOOKING_IN_PROGRESS" },
        [BookingStatus.COMPLETED]: { title: "Event completed", type: "BOOKING_COMPLETED" },
    };
    const notice = statusNotices[payload.status];
    if (notice) {
        await notifyBookingEvent({
            booking,
            title: notice.title,
            message: `Booking ${booking.bookingNumber} (${booking.packageSnapshot.name}) is now ${payload.status.toLowerCase()}.${note ? ` Note: ${note}` : ""}${payload.status === BookingStatus.COMPLETED ? " You can now complete payment from the booking." : ""}`,
            type: notice.type,
            audience: ["customer"],
        });
    }
    return booking;
};

const reportBookingIssue = async (id: string, userId: string, role: string, payload: IReportBookingIssueInput) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
    }
    assertAllowedFields(payload, ["description"], "booking issue report");
    const description = requiredText(payload.description, "Issue description", 1000);

    const managerProfile = role === "manager"
        ? await ManagerProfile.findOne({ userId }).select("_id")
        : null;
    if (role === "manager" && !managerProfile) {
        throw new AppError(403, "Only a registered catering manager can report booking issues");
    }
    const booking = await Booking.findOne({
        _id: id,
        ...(role === "manager"
            ? { managerId: managerProfile?._id }
            : { customerId: userId, hiddenFromCustomerAt: { $exists: false } }),
    });
    if (!booking) {
        throw new AppError(404, "Booking not found");
    }
    if (booking.reportedIssue?.status === BookingIssueStatus.OPEN) {
        throw new AppError(409, "This booking already has an open reported issue");
    }

    booking.reportedIssue = {
        description,
        reportedBy: new mongoose.Types.ObjectId(userId),
        reportedAt: new Date(),
        status: BookingIssueStatus.OPEN,
    };
    await booking.save();
    await notifyBookingEvent({
        booking,
        title: "Issue reported",
        message: `${booking.packageSnapshot.name} · ${booking.bookingNumber}: ${description}`,
        type: "BOOKING_ISSUE",
        audience: role === "customer" ? ["manager", "admin"] : ["customer", "admin"],
    });
    return booking;
};

const handleBookingIssue = async (id: string, adminId: string, payload: IHandleBookingIssueInput) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
    }
    if (!mongoose.isValidObjectId(adminId)) {
        throw new AppError(401, "A valid admin session is required");
    }
    assertAllowedFields(payload, ["status", "handlingNote"], "booking issue handling");
    if (![BookingIssueStatus.RESOLVED, BookingIssueStatus.DISMISSED].includes(payload.status)) {
        throw new AppError(400, "Issue handling status must be RESOLVED or DISMISSED");
    }
    const handlingNote = optionalText(payload.handlingNote, "Handling note", 1000);

    const booking = await Booking.findById(id);
    if (!booking) {
        throw new AppError(404, "Booking not found");
    }
    if (!booking.reportedIssue) {
        throw new AppError(404, "No reported issue was found for this booking");
    }
    if (booking.reportedIssue.status !== BookingIssueStatus.OPEN) {
        throw new AppError(409, "This reported issue has already been handled");
    }

    booking.reportedIssue.status = payload.status;
    booking.reportedIssue.handledBy = new mongoose.Types.ObjectId(adminId);
    booking.reportedIssue.handledAt = new Date();
    booking.reportedIssue.handlingNote = handlingNote;
    await booking.save();
    return booking;
};

const reviewBookingAsAdmin = async (id: string, adminId: string, payload: IAdminReviewBookingInput) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
    }
    if (!mongoose.isValidObjectId(adminId)) {
        throw new AppError(401, "A valid admin session is required");
    }
    assertAllowedFields(payload, ["isFlaggedFraudulent", "fraudReason", "adminNote", "cancelBooking"], "admin booking review");
    if (typeof payload.isFlaggedFraudulent !== "boolean") {
        throw new AppError(400, "isFlaggedFraudulent must be true or false");
    }
    if (payload.cancelBooking !== undefined && typeof payload.cancelBooking !== "boolean") {
        throw new AppError(400, "cancelBooking must be true or false");
    }
    const fraudReason = optionalText(payload.fraudReason, "Fraud reason", 1000);
    const adminNote = optionalText(payload.adminNote, "Admin note", 1000);
    if (payload.isFlaggedFraudulent && !fraudReason) {
        throw new AppError(400, "A fraud reason is required when flagging a booking");
    }
    if (payload.cancelBooking && !payload.isFlaggedFraudulent) {
        throw new AppError(400, "A booking can be cancelled by an admin only when it is flagged fraudulent");
    }

    const booking = await Booking.findById(id);
    if (!booking) {
        throw new AppError(404, "Booking not found");
    }

    booking.isFlaggedFraudulent = payload.isFlaggedFraudulent;
    booking.fraudReason = payload.isFlaggedFraudulent ? fraudReason : undefined;
    booking.fraudMarkedBy = payload.isFlaggedFraudulent ? new mongoose.Types.ObjectId(adminId) : undefined;
    booking.fraudMarkedAt = payload.isFlaggedFraudulent ? new Date() : undefined;
    if (adminNote !== undefined) booking.adminNote = adminNote;

    if (payload.cancelBooking) {
        const activeStatuses = [
            BookingStatus.PENDING,
            BookingStatus.CONFIRMED,
            BookingStatus.PREPARATION,
            BookingStatus.IN_PROGRESS,
        ];
        if (!activeStatuses.includes(booking.bookingStatus)) {
            throw new AppError(400, "Only an active booking can be cancelled during an admin fraud review");
        }
        booking.bookingStatus = BookingStatus.CANCELLED;
        booking.activeKey = undefined;
        booking.statusHistory.push({
            status: BookingStatus.CANCELLED,
            changedBy: new mongoose.Types.ObjectId(adminId),
            changedAt: new Date(),
            note: fraudReason || "Cancelled by an administrator during a fraud review",
        });
    }

    await booking.save();
    if (payload.isFlaggedFraudulent) {
        await notifyBookingEvent({
            booking,
            title: "Booking flagged for fraud review",
            message: `${booking.packageSnapshot.name} · ${booking.bookingNumber}: ${fraudReason ?? "Flagged by an administrator"}`,
            type: "BOOKING_FRAUD",
            audience: ["customer", "manager"],
        });
    }
    if (payload.cancelBooking) {
        await notifyBookingEvent({
            booking,
            title: "Booking cancelled by admin",
            message: `${booking.packageSnapshot.name} · ${booking.bookingNumber} was cancelled during a fraud review.`,
            type: "BOOKING_CANCELLED",
            audience: ["customer", "manager"],
        });
    }
    return booking;
};

const deleteBookingForCustomer = async (id: string, customerId: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
    }

    const booking = await Booking.findOne({ _id: id, customerId });
    if (!booking || booking.hiddenFromCustomerAt) {
        throw new AppError(404, "Booking not found");
    }
    if (![BookingStatus.CANCELLED, BookingStatus.REJECTED].includes(booking.bookingStatus)) {
        throw new AppError(400, "Only cancelled or rejected bookings can be removed from your history");
    }

    booking.hiddenFromCustomerAt = new Date();
    await booking.save();
    return booking;
};

const cancelBooking = async (id: string, customerId: string, note?: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
    }
    if (note !== undefined && typeof note !== "string") {
        throw new AppError(400, "Cancellation note must be text");
    }
    const cleanNote = note?.trim();
    if (cleanNote && cleanNote.length > 500) {
        throw new AppError(400, "Cancellation note must be 500 characters or fewer");
    }

    const booking = await Booking.findOne({ _id: id, customerId });
    if (!booking) {
        throw new AppError(404, "Booking not found");
    }
    if (booking.bookingStatus !== BookingStatus.PENDING) {
        throw new AppError(400, "Customers can cancel only pending bookings");
    }

    booking.bookingStatus = BookingStatus.CANCELLED;
    booking.activeKey = undefined;
    booking.statusHistory.push({
        status: BookingStatus.CANCELLED,
        changedBy: new mongoose.Types.ObjectId(customerId),
        changedAt: new Date(),
        note: cleanNote || "Cancelled by customer",
    });
    await booking.save();
    await notifyBookingEvent({
        booking,
        title: "Booking cancelled by customer",
        message: `${booking.packageSnapshot.name} · ${booking.bookingNumber}${cleanNote ? `: ${cleanNote}` : ""}`,
        type: "BOOKING_CANCELLED",
        audience: ["manager", "admin"],
    });
    return booking;
};

export const BookingService = {
    createBooking,
    checkPackageAvailability,
    getPackageReservedSlots,
    getBookingsForUser,
    getBookingByIdForUser,
    updateBookingStatus,
    cancelBooking,
    deleteBookingForCustomer,
    reportBookingIssue,
    handleBookingIssue,
    reviewBookingAsAdmin,
};

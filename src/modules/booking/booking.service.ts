import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { Category } from "../category/category.model.js";
import { CateringPackage } from "../cateringPackage/cateringPackage.model.js";
import { ManagerProfile } from "../managerProfile/managerProfile.model.js";
import { MenuItem } from "../menuItem/menuItem.model.js";
import {
    BookingStatus,
    ICreateBookingInput,
    IUpdateBookingStatusInput,
} from "./booking.interface.js";
import { Booking } from "./booking.model.js";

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

const createBooking = async (customerId: string, payload: ICreateBookingInput) => {
    assertAllowedFields(
        payload,
        ["packageId", "eventType", "eventDate", "eventTime", "guestCount", "eventLocation", "contactInformation", "specialInstructions"],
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

    const activeStatuses = [
        BookingStatus.PENDING,
        BookingStatus.CONFIRMED,
        BookingStatus.PREPARATION,
        BookingStatus.IN_PROGRESS,
    ];
    const existingActiveBooking = await Booking.exists({
        customerId,
        packageId,
        bookingStatus: { $in: activeStatuses },
    });
    if (existingActiveBooking) {
        throw new AppError(409, "You already have an active booking for this package");
    }
    const activeKey = `${customerId}:${packageId}`;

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
    const eventDate = new Date(payload.eventDate);
    if (Number.isNaN(eventDate.getTime())) {
        throw new AppError(400, "A valid eventDate is required");
    }
    const eventType = requiredText(payload.eventType, "eventType", 100);
    const eventTime = requiredText(payload.eventTime, "eventTime", 50);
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

    try {
        return await Booking.create({
        bookingNumber: generateBookingNumber(),
        customerId: new mongoose.Types.ObjectId(customerId),
        managerId: cateringPackage.managerId,
        packageId: cateringPackage._id,
        packageSnapshot,
        eventType,
        eventDate,
        eventTime,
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
        activeKey,
        statusHistory: [{
            status: BookingStatus.PENDING,
            changedBy: new mongoose.Types.ObjectId(customerId),
            changedAt: now,
            note: "Booking request created",
        }],
        });
    } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) {
            throw new AppError(409, "You already have an active booking for this package");
        }
        throw error;
    }
};

const getBookingsForUser = async (userId: string) => {
    const managerProfile = await ManagerProfile.findOne({ userId }).select("_id");
    const filter = managerProfile
        ? { $or: [
            { customerId: userId, hiddenFromCustomerAt: { $exists: false } },
            { managerId: managerProfile._id },
        ] }
        : { customerId: userId, hiddenFromCustomerAt: { $exists: false } };
    return Booking.find(filter).sort({ createdAt: -1 }).exec();
};

const getBookingByIdForUser = async (id: string, userId: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid booking ID");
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
    return booking;
};

export const BookingService = {
    createBooking,
    getBookingsForUser,
    getBookingByIdForUser,
    updateBookingStatus,
    cancelBooking,
    deleteBookingForCustomer,
};

/**
 * Integration tests for package availability and booking conflict handling.
 *
 * They run only when TEST_MONGO_DB_URL is set and always use a throwaway
 * database name, never the application database:
 *
 *   $env:TEST_MONGO_DB_URL="mongodb://…"
 *   npm run test:integration
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import mongoose from "mongoose";
import { BookingStatus } from "../../src/modules/booking/booking.interface.js";
import { Booking } from "../../src/modules/booking/booking.model.js";
import { BookingService } from "../../src/modules/booking/booking.service.js";
import { CateringPackage } from "../../src/modules/cateringPackage/cateringPackage.model.js";
import { ManagerProfile } from "../../src/modules/managerProfile/managerProfile.model.js";

const mongoUrl = process.env.TEST_MONGO_DB_URL;
const dbName = `caterpro_availability_test_${Date.now()}_${process.pid}`;
const enabled = Boolean(mongoUrl);
const testIf = enabled ? test : test.skip;

if (enabled) {
    before(async () => {
        await mongoose.connect(mongoUrl as string, { dbName });
    });
    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
}

const EVENT_DATE = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const dateOffset = (days: number) => new Date(Date.parse(`${EVENT_DATE}T00:00:00.000Z`) + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const newCustomer = () => new mongoose.Types.ObjectId().toString();

const makePackage = async (buffers: { preparation?: number; cleanup?: number } = {}) => {
    const pkg = await CateringPackage.create({
        managerId: new mongoose.Types.ObjectId(),
        categoryId: new mongoose.Types.ObjectId(),
        name: `Availability Test ${randomUUID().slice(0, 8)}`,
        slug: `availability-test-${randomUUID()}`,
        pricePerPerson: 1000,
        minimumGuests: 1,
        maximumGuests: 100,
        estimatedPreparationTime: 2,
        preparationBufferMinutes: buffers.preparation ?? 0,
        cleanupBufferMinutes: buffers.cleanup ?? 0,
        status: "PUBLISHED",
        availabilityStatus: "AVAILABLE",
    });
    return String(pkg._id);
};

const bookingPayload = (packageId: string, overrides: Record<string, unknown> = {}) => ({
    packageId,
    eventType: "Wedding",
    eventDate: EVENT_DATE,
    eventTime: "17:00",
    eventEndTime: "22:00",
    guestCount: 10,
    eventLocation: "Gulshan, Dhaka",
    contactInformation: { name: "Test Customer", phone: "01700000000" },
    ...overrides,
});

testIf("first booking succeeds, then the same and overlapping slots are blocked", async () => {
    const packageId = await makePackage();

    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "17:00", "22:00")).available, true);

    const booking = await BookingService.createBooking(newCustomer(), bookingPayload(packageId));
    assert.equal(booking.bookingStatus, BookingStatus.PENDING);

    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "17:00", "22:00")).available, false);
    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "18:00", "21:00")).available, false);
    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "16:00", "18:00")).available, false);

    // Another date is free.
    assert.equal((await BookingService.checkPackageAvailability(packageId, dateOffset(1), "17:00", "22:00")).available, true);

    // A second customer cannot book the same slot.
    await assert.rejects(
        () => BookingService.createBooking(newCustomer(), bookingPayload(packageId)),
        /already booked/,
    );
});

testIf("same customer may book the same package on different dates", async () => {
    const packageId = await makePackage();
    const customerId = newCustomer();
    const first = await BookingService.createBooking(customerId, bookingPayload(packageId));
    const second = await BookingService.createBooking(
        customerId,
        bookingPayload(packageId, { eventDate: dateOffset(1) }),
    );
    assert.notEqual(String(first._id), String(second._id));
});

testIf("same date with a non-overlapping slot is allowed", async () => {
    const packageId = await makePackage();
    await BookingService.createBooking(newCustomer(), bookingPayload(packageId, { eventTime: "17:00", eventEndTime: "22:00" }));

    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "22:30", "23:30")).available, true);
    const second = await BookingService.createBooking(
        newCustomer(),
        bookingPayload(packageId, { eventTime: "22:30", eventEndTime: "23:30" }),
    );
    assert.equal(second.eventTime, "22:30");
});

testIf("the public package schedule lists reserved times and omits released slots", async () => {
    const packageId = await makePackage();
    const booking = await BookingService.createBooking(newCustomer(), bookingPayload(packageId));

    const reserved = await BookingService.getPackageReservedSlots(packageId, EVENT_DATE);
    assert.equal(reserved.length, 1);
    assert.deepEqual(reserved[0], {
        eventTime: "17:00",
        eventEndTime: "22:00",
        bookingStatus: BookingStatus.PENDING,
    });
    assert.equal("customerId" in (reserved[0] as object), false);

    await Booking.updateOne({ _id: booking._id }, { $set: { bookingStatus: BookingStatus.COMPLETED } });
    assert.deepEqual(await BookingService.getPackageReservedSlots(packageId, EVENT_DATE), []);
});

testIf("preparation and cleanup buffers block a too-tight same-day slot", async () => {
    const packageId = await makePackage({ preparation: 60, cleanup: 60 });
    await BookingService.createBooking(newCustomer(), bookingPayload(packageId, { eventTime: "10:00", eventEndTime: "12:00" }));

    // One-hour gap: not enough for cleanup + preparation.
    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "13:00", "14:00")).available, false);
    // Two-hour gap: enough for both buffers.
    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "14:00", "15:00")).available, true);
});

testIf("confirmed bookings block; completed, cancelled and rejected bookings release the slot", async () => {
    const packageId = await makePackage();
    const booking = await BookingService.createBooking(newCustomer(), bookingPayload(packageId));

    await Booking.updateOne({ _id: booking._id }, { $set: { bookingStatus: BookingStatus.CONFIRMED } });
    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "17:00", "22:00")).available, false);

    await Booking.updateOne({ _id: booking._id }, { $set: { bookingStatus: BookingStatus.COMPLETED } });
    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "17:00", "22:00")).available, true);

    const cancelled = await BookingService.createBooking(newCustomer(), bookingPayload(packageId, { eventDate: dateOffset(2) }));
    await BookingService.cancelBooking(String(cancelled._id), String(cancelled.customerId));
    assert.equal((await BookingService.checkPackageAvailability(packageId, dateOffset(2), "17:00", "22:00")).available, true);

    const rejected = await BookingService.createBooking(newCustomer(), bookingPayload(packageId, { eventDate: dateOffset(3) }));
    await Booking.updateOne({ _id: rejected._id }, { $set: { bookingStatus: BookingStatus.REJECTED } });
    assert.equal((await BookingService.checkPackageAvailability(packageId, dateOffset(3), "17:00", "22:00")).available, true);
});

testIf("two simultaneous requests for the same slot produce exactly one booking", async () => {
    const packageId = await makePackage();

    const results = await Promise.allSettled([
        BookingService.createBooking(newCustomer(), bookingPayload(packageId)),
        BookingService.createBooking(newCustomer(), bookingPayload(packageId)),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    assert.equal(fulfilled.length, 1, `expected exactly one success, got ${fulfilled.length}`);
    assert.equal(rejected.length, 1);

    const stored = await Booking.countDocuments({
        packageId,
        eventDate: new Date(`${EVENT_DATE}T00:00:00.000Z`),
        bookingStatus: { $in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
    });
    assert.equal(stored, 1);
});

testIf("simultaneous adjacent-day requests that overlap through buffers allow only one reservation", async () => {
    const packageId = await makePackage({ preparation: 60, cleanup: 60 });
    const results = await Promise.allSettled([
        BookingService.createBooking(
            newCustomer(),
            bookingPayload(packageId, { eventTime: "23:00", eventEndTime: "23:59" }),
        ),
        BookingService.createBooking(
            newCustomer(),
            bookingPayload(packageId, { eventDate: dateOffset(1), eventTime: "00:30", eventEndTime: "01:00" }),
        ),
    ]);
    assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
    assert.equal(results.filter((result) => result.status === "rejected").length, 1);
});

testIf("a slot checked as available is rejected if another customer books before submission", async () => {
    const packageId = await makePackage();

    assert.equal((await BookingService.checkPackageAvailability(packageId, EVENT_DATE, "17:00", "22:00")).available, true);
    await BookingService.createBooking(newCustomer(), bookingPayload(packageId));

    // The preview said available, but the authoritative check on create rejects it.
    await assert.rejects(
        () => BookingService.createBooking(newCustomer(), bookingPayload(packageId)),
        /already booked/,
    );
});

testIf("invalid dates and time ranges are rejected", async () => {
    const packageId = await makePackage();

    await assert.rejects(() => BookingService.checkPackageAvailability(packageId, "2027-02-30", "17:00", "22:00"), /Invalid date/);
    await assert.rejects(() => BookingService.checkPackageAvailability(packageId, "25-01-2027", "17:00", "22:00"), /YYYY-MM-DD/);
    await assert.rejects(() => BookingService.checkPackageAvailability(packageId, EVENT_DATE, "22:00", "17:00"), /endTime must be after/);
    await assert.rejects(() => BookingService.checkPackageAvailability(packageId, EVENT_DATE, "17:00", "17:00"), /endTime must be after/);
    await assert.rejects(
        () => BookingService.createBooking(newCustomer(), bookingPayload(packageId, { eventEndTime: "16:00" })),
        /eventEndTime must be after/,
    );
    await assert.rejects(
        () => BookingService.createBooking(newCustomer(), bookingPayload(packageId, { eventDate: "2020-01-01" })),
        /cannot be in the past/,
    );
});

testIf("owners are isolated: other customers and managers cannot access or change a booking", async () => {
    const packageId = await makePackage();
    const owner = newCustomer();
    const booking = await BookingService.createBooking(owner, bookingPayload(packageId));

    const stranger = newCustomer();
    await assert.rejects(
        () => BookingService.getBookingByIdForUser(String(booking._id), stranger),
        /Booking not found/,
    );
    await assert.rejects(
        () => BookingService.cancelBooking(String(booking._id), stranger),
        /Booking not found/,
    );

    const managerA = await ManagerProfile.create({ userId: new mongoose.Types.ObjectId(), businessName: "Owner Manager" });
    const managerB = await ManagerProfile.create({ userId: new mongoose.Types.ObjectId(), businessName: "Other Manager" });
    await Booking.updateOne({ _id: booking._id }, { $set: { managerId: managerA._id } });

    await assert.rejects(
        () => BookingService.updateBookingStatus(String(booking._id), String(managerB.userId), { status: BookingStatus.CONFIRMED }),
        /Booking not found/,
    );
    await assert.rejects(
        () => BookingService.getBookingByIdForUser(String(booking._id), String(managerB.userId)),
        /Booking not found/,
    );

    const confirmed = await BookingService.updateBookingStatus(String(booking._id), String(managerA.userId), { status: BookingStatus.CONFIRMED });
    assert.equal(confirmed.bookingStatus, BookingStatus.CONFIRMED);

    const adminView = await BookingService.getBookingByIdForUser(String(booking._id), newCustomer(), "admin");
    assert.equal(String(adminView._id), String(booking._id));
});

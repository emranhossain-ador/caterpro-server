import assert from "node:assert/strict";
import test from "node:test";
import {
    AVAILABILITY_MESSAGES,
    BLOCKING_BOOKING_STATUSES,
    bookingMinutes,
    dateKeyBounds,
    dhakaDateKey,
    findConflict,
    hasTimeConflict,
    hasWindowConflict,
    packageBuffers,
    parseDateKey,
    parseTime,
    timeToMinutes,
} from "../../src/modules/booking/availability.js";
import { BookingStatus } from "../../src/modules/booking/booking.interface.js";

const noBuffers = { preparation: 0, cleanup: 0 };
const hourBuffers = { preparation: 60, cleanup: 60 };

test("timeToMinutes converts 24-hour times", () => {
    assert.equal(timeToMinutes("00:00"), 0);
    assert.equal(timeToMinutes("17:30"), 17 * 60 + 30);
    assert.equal(timeToMinutes("23:59"), 23 * 60 + 59);
});

test("parseTime accepts HH:MM and rejects invalid values", () => {
    assert.equal(parseTime("09:05", "startTime"), "09:05");
    for (const invalid of ["24:00", "9:05", "09:60", "", undefined, 930]) {
        assert.throws(() => parseTime(invalid, "startTime"), /24-hour HH:MM/);
    }
});

test("parseDateKey accepts real calendar dates and rejects impossible ones", () => {
    assert.equal(parseDateKey("2027-01-25", "date"), "2027-01-25");
    assert.throws(() => parseDateKey("2027-02-30", "date"), /Invalid date/);
    assert.throws(() => parseDateKey("25-01-2027", "date"), /YYYY-MM-DD/);
    assert.throws(() => parseDateKey(undefined, "date"), /YYYY-MM-DD/);
});

test("dateKeyBounds covers exactly the UTC calendar day of the key", () => {
    const { start, end } = dateKeyBounds("2027-01-25");
    assert.equal(start.toISOString(), "2027-01-25T00:00:00.000Z");
    assert.equal(end.toISOString(), "2027-01-26T00:00:00.000Z");
});

test("dhakaDateKey resolves the date in Asia/Dhaka, not the host timezone", () => {
    // 20:00 UTC on 24 January is 02:00 on 25 January in Dhaka (UTC+6).
    assert.equal(dhakaDateKey(new Date("2027-01-24T20:00:00.000Z")), "2027-01-25");
    assert.equal(dhakaDateKey(new Date("2027-01-24T17:59:00.000Z")), "2027-01-24");
});

test("identical slots conflict", () => {
    assert.equal(
        hasTimeConflict({ eventTime: "17:00", eventEndTime: "22:00" }, 17 * 60, 22 * 60, noBuffers),
        true,
    );
});

test("partially overlapping and contained slots conflict", () => {
    const existing = { eventTime: "17:00", eventEndTime: "22:00" };
    assert.equal(hasTimeConflict(existing, 18 * 60, 21 * 60, noBuffers), true); // contained request
    assert.equal(hasTimeConflict(existing, 16 * 60, 18 * 60, noBuffers), true); // overlaps start
    assert.equal(hasTimeConflict(existing, 21 * 60, 23 * 60, noBuffers), true); // overlaps end
    assert.equal(hasTimeConflict(existing, 16 * 60, 23 * 60, noBuffers), true); // contains existing
});

test("back-to-back slots do not conflict when there is no buffer", () => {
    const existing = { eventTime: "17:00", eventEndTime: "22:00" };
    assert.equal(hasTimeConflict(existing, 22 * 60, 23 * 60, noBuffers), false);
    assert.equal(hasTimeConflict(existing, 15 * 60, 17 * 60, noBuffers), false);
});

test("same-day non-overlapping slots need room for cleanup and preparation buffers", () => {
    const existing = { eventTime: "10:00", eventEndTime: "12:00" };
    // A one-hour gap only fits the previous cleanup, not the next preparation.
    assert.equal(hasTimeConflict(existing, 13 * 60, 14 * 60, hourBuffers), true);
    // A two-hour gap fits cleanup + preparation.
    assert.equal(hasTimeConflict(existing, 14 * 60, 15 * 60, hourBuffers), false);
    // Before the event, the same rule applies symmetrically: a one-hour gap is not enough…
    assert.equal(hasTimeConflict(existing, 8 * 60 + 30, 9 * 60, hourBuffers), true);
    // …while ending two hours before the next event leaves room for both buffers.
    assert.equal(hasTimeConflict(existing, 7 * 60, 8 * 60, hourBuffers), false);
});

test("legacy bookings without an end time block a four-hour window", () => {
    assert.deepEqual(bookingMinutes({ eventTime: "10:00" }), { start: 600, end: 840 });
    assert.equal(hasTimeConflict({ eventTime: "10:00" }, 13 * 60, 14 * 60, noBuffers), true);
    assert.equal(hasTimeConflict({ eventTime: "10:00" }, 14 * 60, 15 * 60, noBuffers), false);
});

test("unparseable legacy times block conservatively", () => {
    assert.equal(hasTimeConflict({ eventTime: "invalid" }, 600, 660, noBuffers), true);
    assert.equal(hasTimeConflict({ eventTime: "10:00", eventEndTime: "09:00" }, 600, 660, noBuffers), true);
});

test("buffers that spill over midnight still block an early next-day slot", () => {
    // Previous-day booking 23:30–23:59 is -30…-1 minutes relative to the requested day.
    assert.equal(hasWindowConflict(-30, -1, 15, 45, hourBuffers), true);
    // Next-day booking 00:30–02:00 is 1470…1560; its preparation starts at 1410 (23:30).
    assert.equal(hasWindowConflict(1470, 1560, 23 * 60, 23 * 60 + 30, hourBuffers), true);
    // A midday slot is far away from either neighbour.
    assert.equal(hasWindowConflict(-30, -1, 12 * 60, 13 * 60, hourBuffers), false);
});

test("findConflict returns the first overlapping candidate only", () => {
    const candidates = [
        { id: "early", eventTime: "08:00", eventEndTime: "09:00" },
        { id: "overlap", eventTime: "10:00", eventEndTime: "12:00" },
        { id: "later", eventTime: "11:00", eventEndTime: "13:00" },
    ];
    assert.equal(findConflict(candidates, 11 * 60, 11 * 60 + 30, noBuffers)?.id, "overlap");
    assert.equal(findConflict(candidates, 9 * 60, 10 * 60, noBuffers), undefined);
});

test("package buffers fall back to 60 minutes and keep configured values", () => {
    assert.deepEqual(packageBuffers({}), { preparation: 60, cleanup: 60 });
    assert.deepEqual(packageBuffers({ preparationBufferMinutes: 0, cleanupBufferMinutes: 90 }), { preparation: 0, cleanup: 90 });
});

test("only active statuses block a slot", () => {
    const expected = [
        BookingStatus.PENDING,
        BookingStatus.CONFIRMED,
        BookingStatus.PREPARATION,
        BookingStatus.IN_PROGRESS,
    ];
    assert.deepEqual(BLOCKING_BOOKING_STATUSES, expected);
    assert.equal(BLOCKING_BOOKING_STATUSES.includes(BookingStatus.COMPLETED), false);
    assert.equal(BLOCKING_BOOKING_STATUSES.includes(BookingStatus.CANCELLED), false);
    assert.equal(BLOCKING_BOOKING_STATUSES.includes(BookingStatus.REJECTED), false);
});

test("the unavailable message tells the customer to pick another slot", () => {
    assert.match(AVAILABILITY_MESSAGES.unavailable, /already booked/);
    assert.match(AVAILABILITY_MESSAGES.unavailable, /another date or time/);
});

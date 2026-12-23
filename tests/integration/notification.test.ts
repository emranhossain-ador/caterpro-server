/**
 * Notification collection/API tests. They run only when TEST_MONGO_DB_URL is set
 * and use a disposable database that is dropped afterward:
 *
 *   $env:TEST_MONGO_DB_URL="mongodb://…"
 *   npm run test:integration
 */
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import mongoose, { Types } from "mongoose";
import { ManagerProfile } from "../../src/modules/managerProfile/managerProfile.model.js";
import { Notification } from "../../src/modules/notification/notification.model.js";
import { NotificationService, notifyBookingEvent } from "../../src/modules/notification/notification.service.js";

const mongoUrl = process.env.TEST_MONGO_DB_URL;
const enabled = Boolean(mongoUrl);
const dbName = `caterpro_notification_test_${Date.now()}_${process.pid}`;
const testIf = enabled ? test : test.skip;

if (enabled) {
    before(async () => {
        await mongoose.connect(mongoUrl as string, { dbName });
        await Notification.init();
    });
    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });
}

const newUserId = () => new Types.ObjectId().toString();

testIf("lists only the signed-in user's notifications, newest first with pagination", async () => {
    const userA = newUserId();
    const userB = newUserId();
    for (let index = 0; index < 6; index += 1) {
        await NotificationService.createMany([userA], {
            title: `A${index}`,
            message: `Message ${index}`,
            type: "BOOKING_CREATED",
        });
    }
    await NotificationService.createMany([userB], { title: "B", message: "Other user", type: "PAYMENT_RECEIVED" });

    const latest = await NotificationService.listForUser(userA, { limit: 5 });
    assert.equal(latest.items.length, 5);
    assert.equal(latest.total, 6);
    assert.equal(latest.unreadCount, 6);
    assert.equal(latest.pages, 2);
    assert.equal(latest.items[0].title, "A5");
    assert.ok(latest.items.every((item) => String(item.userId) === userA));

    const pageTwo = await NotificationService.listForUser(userA, { limit: 5, page: 2 });
    assert.equal(pageTwo.items.length, 1);
    assert.equal(pageTwo.items[0].title, "A0");

    const otherUser = await NotificationService.listForUser(userB, { limit: 5 });
    assert.equal(otherUser.total, 1);
    assert.equal(otherUser.items[0].title, "B");
});

testIf("marks one or all of a user's notifications read without touching another user", async () => {
    const owner = newUserId();
    const stranger = newUserId();
    await NotificationService.createMany([owner, stranger], {
        title: "Shared event",
        message: "One document per user",
        type: "BOOKING_CONFIRMED",
    });
    const ownerItem = await Notification.findOne({ userId: owner });
    assert.ok(ownerItem);

    await assert.rejects(() => NotificationService.markRead(String(ownerItem._id), stranger), /Notification not found/);
    const read = await NotificationService.markRead(String(ownerItem._id), owner);
    assert.equal(read.isRead, true);
    assert.equal((await NotificationService.listForUser(owner)).unreadCount, 0);
    assert.equal((await NotificationService.listForUser(stranger)).unreadCount, 1);

    const all = await NotificationService.markAllRead(owner);
    assert.equal(all.modified, 0);

    const unreadOwner = newUserId();
    await NotificationService.createMany([unreadOwner, unreadOwner], {
        title: "Deduplicated",
        message: "Duplicate ids create one notification",
        type: "BOOKING_ISSUE",
    });
    assert.equal(await Notification.countDocuments({ userId: unreadOwner }), 1);
    assert.equal((await NotificationService.markAllRead(unreadOwner)).modified, 1);
});

testIf("validates page and limit", async () => {
    const userId = newUserId();
    await assert.rejects(() => NotificationService.listForUser(userId, { page: 0 }), /page/);
    await assert.rejects(() => NotificationService.listForUser(userId, { limit: 0 }), /limit/);
    await assert.rejects(() => NotificationService.listForUser(userId, { limit: 51 }), /limit/);
});

testIf("notifies the assigned manager and every active admin of a booking event", async () => {
    const manager = await ManagerProfile.create({
        userId: new Types.ObjectId(),
        businessName: "Notification Manager",
    });
    const adminId = new Types.ObjectId();
    await mongoose.connection.db!.collection("user").insertOne({ _id: adminId, role: "admin", banned: false });

    const created = await notifyBookingEvent({
        booking: {
            _id: new Types.ObjectId(),
            customerId: new Types.ObjectId(),
            managerId: manager._id,
        },
        title: "New booking request",
        message: "A customer requested a package.",
        type: "BOOKING_CREATED",
        audience: ["manager", "admin"],
    });

    assert.equal(created, 2);
    assert.equal(await Notification.countDocuments({ userId: manager.userId }), 1);
    assert.equal(await Notification.countDocuments({ userId: adminId }), 1);
});

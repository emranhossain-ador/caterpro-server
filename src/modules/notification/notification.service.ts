import mongoose, { Types } from "mongoose";
import AppError from "../../errors/AppError.js";
import { ManagerProfile } from "../managerProfile/managerProfile.model.js";
import { Notification } from "./notification.model.js";
import type {
    INotification,
    INotificationListQuery,
    NotificationEntityType,
    NotificationType,
} from "./notification.interface.js";

type NotificationAudience = Array<"customer" | "manager" | "admin">;

type CreateNotificationPayload = {
    title: string;
    message: string;
    type: NotificationType;
    relatedEntityType?: NotificationEntityType;
    relatedEntityId?: Types.ObjectId;
};

const MAX_PAGE_SIZE = 50;

const createMany = async (
    userIds: Array<string | Types.ObjectId>,
    payload: CreateNotificationPayload,
): Promise<number> => {
    const uniqueIds = [...new Set(userIds.map(String))]
        .filter((id) => mongoose.isValidObjectId(id));
    if (!uniqueIds.length) return 0;

    try {
        const created = await Notification.insertMany(uniqueIds.map((userId) => ({
            userId: new Types.ObjectId(userId),
            title: payload.title,
            message: payload.message,
            type: payload.type,
            relatedEntityType: payload.relatedEntityType,
            relatedEntityId: payload.relatedEntityId,
            isRead: false,
        })));
        return created.length;
    } catch (error) {
        // A notification failure must never undo a booking or payment.
        console.error("Could not create notifications:", error instanceof Error ? error.message : error);
        return 0;
    }
};

/** Better Auth stores accounts in the shared `user` collection; admin IDs live there. */
const resolveAdminUserIds = async (): Promise<Types.ObjectId[]> => {
    try {
        const database = mongoose.connection.db;
        if (!database) return [];
        const admins = await database.collection("user")
            .find({ role: "admin", banned: { $ne: true } })
            .project({ _id: 1 })
            .toArray();
        return admins
            .map((admin) => String(admin._id))
            .filter((id) => /^[a-f\d]{24}$/i.test(id))
            .map((id) => new Types.ObjectId(id));
    } catch {
        return [];
    }
};

export const notifyBookingEvent = async (input: {
    booking: { _id: Types.ObjectId; customerId: Types.ObjectId; managerId: Types.ObjectId };
    title: string;
    message: string;
    type: NotificationType;
    audience: NotificationAudience;
}): Promise<number> => {
    const userIds: Array<string | Types.ObjectId> = [];
    if (input.audience.includes("customer")) userIds.push(input.booking.customerId);
    if (input.audience.includes("manager")) {
        const manager = await ManagerProfile.findById(input.booking.managerId).select("userId").lean();
        if (manager?.userId) userIds.push(manager.userId);
    }
    if (input.audience.includes("admin")) userIds.push(...await resolveAdminUserIds());

    return createMany(userIds, {
        title: input.title,
        message: input.message,
        type: input.type,
        relatedEntityType: "BOOKING",
        relatedEntityId: input.booking._id,
    });
};

const listForUser = async (userId: string, query: INotificationListQuery = {}) => {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    if (!Number.isInteger(page) || page < 1) throw new AppError(400, "page must be a positive integer");
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE) {
        throw new AppError(400, `limit must be between 1 and ${MAX_PAGE_SIZE}`);
    }
    const filter = { userId, ...(query.unreadOnly ? { isRead: false } : {}) };
    const [items, total, unreadCount] = await Promise.all([
        Notification.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        Notification.countDocuments(filter),
        Notification.countDocuments({ userId, isRead: false }),
    ]);
    return {
        items,
        total,
        unreadCount,
        page,
        limit,
        pages: Math.max(1, Math.ceil(total / limit)),
    };
};

const markRead = async (id: string, userId: string): Promise<INotification> => {
    if (!mongoose.isValidObjectId(id)) throw new AppError(400, "Invalid notification ID");
    const notification = await Notification.findOneAndUpdate(
        { _id: id, userId },
        { $set: { isRead: true } },
        { new: true },
    );
    if (!notification) throw new AppError(404, "Notification not found");
    return notification;
};

const markAllRead = async (userId: string) => {
    const result = await Notification.updateMany(
        { userId, isRead: false },
        { $set: { isRead: true } },
    );
    return { modified: result.modifiedCount };
};

export const NotificationService = {
    createMany,
    notifyBookingEvent,
    listForUser,
    markRead,
    markAllRead,
};

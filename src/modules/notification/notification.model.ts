import mongoose, { Schema } from "mongoose";
import type { INotification, NotificationEntityType, NotificationType } from "./notification.interface.js";

const NOTIFICATION_TYPES: NotificationType[] = [
    "BOOKING_CREATED",
    "BOOKING_CONFIRMED",
    "BOOKING_REJECTED",
    "BOOKING_CANCELLED",
    "BOOKING_PREPARATION",
    "BOOKING_IN_PROGRESS",
    "BOOKING_COMPLETED",
    "PAYMENT_RECEIVED",
    "PAYMENT_FAILED",
    "BOOKING_ISSUE",
    "BOOKING_FRAUD",
];
const ENTITY_TYPES: NotificationEntityType[] = ["BOOKING", "PAYMENT", "PACKAGE"];

const notificationSchema = new Schema<INotification>(
    {
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        title: { type: String, required: true, trim: true, maxlength: 150 },
        message: { type: String, required: true, trim: true, maxlength: 1000 },
        type: { type: String, enum: NOTIFICATION_TYPES, required: true },
        relatedEntityType: { type: String, enum: ENTITY_TYPES },
        relatedEntityId: { type: Schema.Types.ObjectId },
        isRead: { type: Boolean, default: false, required: true },
    },
    { timestamps: true },
);

// Every read is scoped to one user, newest first, optionally unread only.
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

export const Notification = mongoose.model<INotification>("Notification", notificationSchema);

import { Types } from "mongoose";

export type NotificationType =
    | "BOOKING_CREATED"
    | "BOOKING_CONFIRMED"
    | "BOOKING_REJECTED"
    | "BOOKING_CANCELLED"
    | "BOOKING_PREPARATION"
    | "BOOKING_IN_PROGRESS"
    | "BOOKING_COMPLETED"
    | "PAYMENT_RECEIVED"
    | "PAYMENT_FAILED"
    | "BOOKING_ISSUE"
    | "BOOKING_FRAUD";

export type NotificationEntityType = "BOOKING" | "PAYMENT" | "PACKAGE";

export interface INotification {
    userId: Types.ObjectId;
    title: string;
    message: string;
    type: NotificationType;
    relatedEntityType?: NotificationEntityType;
    relatedEntityId?: Types.ObjectId;
    isRead: boolean;
    createdAt?: Date;
    updatedAt?: Date;
}

export interface INotificationListQuery {
    page?: number;
    limit?: number;
    unreadOnly?: boolean;
}

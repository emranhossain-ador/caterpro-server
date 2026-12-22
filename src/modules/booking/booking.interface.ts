import { Types } from "mongoose";

export enum BookingStatus {
    PENDING = "PENDING",
    CONFIRMED = "CONFIRMED",
    PREPARATION = "PREPARATION",
    IN_PROGRESS = "IN_PROGRESS",
    COMPLETED = "COMPLETED",
    REJECTED = "REJECTED",
    CANCELLED = "CANCELLED",
}

export enum PaymentStatus {
    PENDING = "PENDING",
    PAID = "PAID",
    FAILED = "FAILED",
    REFUNDED = "REFUNDED",
}

export interface IBookingContactInformation {
    name: string;
    phone: string;
    email?: string;
}

export interface IBookingPackageMenuItemSnapshot {
    name: string;
    description?: string;
    image?: string;
    category: string;
}

export interface IBookingPackageSnapshot {
    name: string;
    description?: string;
    images: string[];
    categoryName?: string;
    pricePerPerson: number;
    minimumGuests: number;
    maximumGuests: number;
    estimatedPreparationTime: number;
    menuItems: IBookingPackageMenuItemSnapshot[];
}

export interface IBookingStatusHistory {
    status: BookingStatus;
    changedBy: Types.ObjectId;
    changedAt: Date;
    note?: string;
}

export interface IBooking {
    bookingNumber: string;
    customerId: Types.ObjectId;
    managerId: Types.ObjectId;
    packageId: Types.ObjectId;
    packageSnapshot: IBookingPackageSnapshot;
    eventType: string;
    eventDate: Date;
    eventTime: string;
    guestCount: number;
    eventLocation: string;
    contactInformation: IBookingContactInformation;
    specialInstructions?: string;
    pricePerPerson: number;
    totalAmount: number;
    bookingStatus: BookingStatus;
    paymentStatus: PaymentStatus;
    statusHistory: IBookingStatusHistory[];
    /** Unique while the booking is active; removed after cancellation, rejection or completion. */
    activeKey?: string;
    /** Customer-only soft removal; the assigned manager retains the audit record. */
    hiddenFromCustomerAt?: Date;
    createdAt?: Date;
    updatedAt?: Date;
}

export interface ICreateBookingInput {
    packageId: string;
    eventType: string;
    eventDate: string;
    eventTime: string;
    guestCount: number;
    eventLocation: string;
    contactInformation: IBookingContactInformation;
    specialInstructions?: string;
}

export interface IUpdateBookingStatusInput {
    status: BookingStatus;
    note?: string;
}

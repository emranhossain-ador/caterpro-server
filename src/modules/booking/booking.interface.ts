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
    UNPAID = "UNPAID",
    PAID = "PAID",
}

export enum BookingIssueStatus {
    OPEN = "OPEN",
    RESOLVED = "RESOLVED",
    DISMISSED = "DISMISSED",
}

export interface IBookingIssueReport {
    description: string;
    reportedBy: Types.ObjectId;
    reportedAt: Date;
    status: BookingIssueStatus;
    handledBy?: Types.ObjectId;
    handledAt?: Date;
    handlingNote?: string;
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
    /** Event end time ("HH:MM"). Legacy bookings without it are treated as eventTime + 4h. */
    eventEndTime: string;
    guestCount: number;
    eventLocation: string;
    contactInformation: IBookingContactInformation;
    specialInstructions?: string;
    pricePerPerson: number;
    totalAmount: number;
    bookingStatus: BookingStatus;
    paymentStatus: PaymentStatus;
    paymentRecordId?: Types.ObjectId;
    paymentTransactionId?: string;
    paidAt?: Date;
    statusHistory: IBookingStatusHistory[];
    reportedIssue?: IBookingIssueReport;
    isFlaggedFraudulent?: boolean;
    fraudReason?: string;
    fraudMarkedBy?: Types.ObjectId;
    fraudMarkedAt?: Date;
    adminNote?: string;
    /** Legacy booking key retained for existing records; new reservations rely on package/date slot locks. */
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
    eventEndTime: string;
    guestCount: number;
    eventLocation: string;
    contactInformation: IBookingContactInformation;
    specialInstructions?: string;
}

export interface IReservedPackageSlot {
    eventTime: string;
    eventEndTime?: string;
    bookingStatus: BookingStatus;
}

export interface IAvailabilityResult {
    available: boolean;
    message: string;
}

export interface IUpdateBookingStatusInput {
    status: BookingStatus;
    note?: string;
}

export interface IReportBookingIssueInput {
    description: string;
}

export interface IHandleBookingIssueInput {
    status: BookingIssueStatus.RESOLVED | BookingIssueStatus.DISMISSED;
    handlingNote?: string;
}

export interface IAdminReviewBookingInput {
    isFlaggedFraudulent: boolean;
    fraudReason?: string;
    adminNote?: string;
    cancelBooking?: boolean;
}

export interface IAdminBookingFilters {
    customerSearch?: string;
    managerId?: string;
    eventDate?: string;
    paymentStatus?: string;
    bookingStatus?: string;
    issueStatus?: string;
    fraudulent?: boolean;
}

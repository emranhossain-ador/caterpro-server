import mongoose, { Schema } from "mongoose";
import {
    BookingStatus,
    IBooking,
    IBookingContactInformation,
    IBookingPackageMenuItemSnapshot,
    IBookingPackageSnapshot,
    IBookingStatusHistory,
    PaymentStatus,
} from "./booking.interface.js";

const contactInformationSchema = new Schema<IBookingContactInformation>(
    {
        name: { type: String, required: true, trim: true },
        phone: { type: String, required: true, trim: true },
        email: { type: String, trim: true, lowercase: true },
    },
    { _id: false },
);

const packageMenuItemSnapshotSchema = new Schema<IBookingPackageMenuItemSnapshot>(
    {
        name: { type: String, required: true },
        description: String,
        image: String,
        category: { type: String, required: true },
    },
    { _id: false },
);

const packageSnapshotSchema = new Schema<IBookingPackageSnapshot>(
    {
        name: { type: String, required: true },
        description: String,
        images: { type: [String], default: [] },
        categoryName: String,
        pricePerPerson: { type: Number, min: 0 },
        minimumGuests: { type: Number, min: 1 },
        maximumGuests: { type: Number, min: 1 },
        estimatedPreparationTime: { type: Number, min: 0 },
        menuItems: { type: [packageMenuItemSnapshotSchema], default: [] },
    },
    { _id: false },
);

const statusHistorySchema = new Schema<IBookingStatusHistory>(
    {
        status: {
            type: String,
            enum: Object.values(BookingStatus),
            required: true,
        },
        changedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        changedAt: { type: Date, required: true },
        note: { type: String, trim: true },
    },
    { _id: false },
);

const bookingSchema = new Schema<IBooking>(
    {
        bookingNumber: {
            type: String,
            required: true,
            unique: true,
        },
        customerId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            index: true,
        },
        managerId: {
            type: Schema.Types.ObjectId,
            ref: "ManagerProfile",
            required: true,
            index: true,
        },
        packageId: {
            type: Schema.Types.ObjectId,
            ref: "CateringPackage",
            required: true,
        },
        packageSnapshot: {
            type: packageSnapshotSchema,
            required: true,
        },
        eventType: { type: String, required: true, trim: true },
        eventDate: { type: Date, required: true },
        eventTime: { type: String, required: true, trim: true },
        guestCount: {
            type: Number,
            required: true,
            min: 1,
            validate: Number.isInteger,
        },
        eventLocation: { type: String, required: true, trim: true },
        contactInformation: {
            type: contactInformationSchema,
            required: true,
        },
        specialInstructions: { type: String, trim: true },
        pricePerPerson: { type: Number, required: true, min: 0 },
        totalAmount: { type: Number, required: true, min: 0 },
        bookingStatus: {
            type: String,
            enum: Object.values(BookingStatus),
            default: BookingStatus.PENDING,
            required: true,
        },
        paymentStatus: {
            type: String,
            enum: Object.values(PaymentStatus),
            default: PaymentStatus.PENDING,
            required: true,
        },
        statusHistory: {
            type: [statusHistorySchema],
            default: [],
        },
        activeKey: { type: String },
        hiddenFromCustomerAt: { type: Date },
    },
    { timestamps: true },
);

bookingSchema.index({ customerId: 1, createdAt: -1 });
bookingSchema.index({ managerId: 1, createdAt: -1 });
bookingSchema.index({ activeKey: 1 }, { unique: true, sparse: true });

export const Booking = mongoose.model<IBooking>("Booking", bookingSchema);

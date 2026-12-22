import mongoose, { Schema } from "mongoose";
import {
    AvailabilityStatus,
    ICateringPackage,
    PackageStatus,
} from "./cateringPackage.interface.js";

const cateringPackageSchema = new Schema<ICateringPackage>(
    {
        managerId: {
            type: Schema.Types.ObjectId,
            ref: "ManagerProfile",
            required: true,
        },
        categoryId: {
            type: Schema.Types.ObjectId,
            ref: "Category",
            required: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        slug: {
            type: String,
            required: true,
            trim: true,
        },
        description: {
            type: String,
            trim: true,
        },
        images: {
            type: [String],
            default: [],
        },
        pricePerPerson: {
            type: Number,
            required: true,
            min: 0,
        },
        minimumGuests: {
            type: Number,
            required: true,
            min: 1,
            validate: Number.isInteger,
        },
        maximumGuests: {
            type: Number,
            required: true,
            min: 1,
            validate: Number.isInteger,
        },
        estimatedPreparationTime: {
            type: Number,
            required: true,
            min: 0,
            validate: Number.isInteger,
        },
        preparationBufferMinutes: {
            type: Number,
            min: 0,
            validate: Number.isInteger,
            default: 60,
        },
        cleanupBufferMinutes: {
            type: Number,
            min: 0,
            validate: Number.isInteger,
            default: 60,
        },
        menuItems: {
            type: [{
                type: Schema.Types.ObjectId,
                ref: "MenuItem",
            }],
            default: [],
        },
        isFeatured: {
            type: Boolean,
            default: false,
        },
        availabilityStatus: {
            type: String,
            enum: ["AVAILABLE", "UNAVAILABLE"] satisfies AvailabilityStatus[],
            default: "AVAILABLE",
        },
        status: {
            type: String,
            enum: ["DRAFT", "PUBLISHED", "ARCHIVED"] satisfies PackageStatus[],
            default: "DRAFT",
        },
    },
    { timestamps: true },
);

cateringPackageSchema.index({ managerId: 1, slug: 1 }, { unique: true });

export const CateringPackage = mongoose.model<ICateringPackage>(
    "CateringPackage",
    cateringPackageSchema,
);

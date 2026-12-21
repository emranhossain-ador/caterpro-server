import mongoose, { Schema } from "mongoose";
import {
    AvailabilityStatus,
    ICateringMenuItem,
    ICateringPackage,
    PackageStatus,
} from "./cateringPackage.interface.js";

const menuItemSchema = new Schema<ICateringMenuItem>({
    name: {
        type: String,
        required: true,
        trim: true,
    },
    description: {
        type: String,
        trim: true,
    },
    category: {
        type: String,
        trim: true,
    },
    image: String,
    isVegetarian: {
        type: Boolean,
        default: false,
    },
    isAvailable: {
        type: Boolean,
        default: true,
    },
});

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
        menuItems: {
            type: [menuItemSchema],
            default: [],
        },
        features: {
            type: [String],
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

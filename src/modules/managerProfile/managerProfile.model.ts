import mongoose, { Schema } from "mongoose";
import { IManagerProfile } from "./managerProfile.interface.js";

const managerProfileSchema = new Schema<IManagerProfile>(
    {
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true,
        },
        businessName: {
            type: String,
            required: true,
            trim: true,
        },
        businessDescription: {
            type: String,
            trim: true,
        },
        businessEmail: {
            type: String,
            trim: true,
            lowercase: true,
        },
        businessPhone: {
            type: String,
            trim: true,
        },
        businessAddress: {
            type: String,
            trim: true,
        },
        businessLogo: {
            type: String,
            trim: true,
        },
        businessImages: {
            type: [String],
            default: [],
        },
        verificationStatus: {
            type: String,
            enum: ["PENDING", "APPROVED", "REJECTED"],
            default: "PENDING",
        },
        isApproved: {
            type: Boolean,
            default: false,
        },
    },
    { timestamps: true },
);

export const ManagerProfile = mongoose.model<IManagerProfile>(
    "ManagerProfile",
    managerProfileSchema,
);

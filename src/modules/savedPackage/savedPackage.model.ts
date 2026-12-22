import mongoose, { Schema } from "mongoose";
import { ISavedPackage } from "./savedPackage.interface.js";

const savedPackageSchema = new Schema<ISavedPackage>(
    {
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        packageId: {
            type: Schema.Types.ObjectId,
            ref: "CateringPackage",
            required: true,
        },
    },
    { timestamps: true },
);

savedPackageSchema.index({ userId: 1, packageId: 1 }, { unique: true });

export const SavedPackage = mongoose.model<ISavedPackage>(
    "SavedPackage",
    savedPackageSchema,
);

import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { IManagerProfile, IManagerProfileUpdate } from "./managerProfile.interface.js";
import { ManagerProfile } from "./managerProfile.model.js";

let businessImagesMigration: Promise<void> | null = null;

const migrateBusinessImagesToLogo = async () => {
    if (!businessImagesMigration) {
        businessImagesMigration = ManagerProfile.collection.updateMany(
            { businessImages: { $exists: true } },
            [
                {
                    $set: {
                        businessLogo: {
                            $ifNull: ["$businessLogo", { $arrayElemAt: ["$businessImages", 0] }],
                        },
                    },
                },
                { $unset: "businessImages" },
            ],
        ).then(() => undefined).catch((error: unknown) => {
            businessImagesMigration = null;
            throw error;
        });
    }

    await businessImagesMigration;
};

const createManagerProfile = async (payload: IManagerProfile) => {
    await migrateBusinessImagesToLogo();
    if (!payload.userId || !mongoose.isValidObjectId(payload.userId)) {
        throw new AppError(400, "A valid userId is required");
    }

    const businessName = payload.businessName?.trim();
    if (!businessName) {
        throw new AppError(400, "Business name is required");
    }

    const existingProfile = await ManagerProfile.findOne({ userId: payload.userId });
    if (existingProfile) {
        throw new AppError(409, "A manager profile already exists for this user");
    }

    return ManagerProfile.create({
        ...payload,
        businessName
    });
};

const getManagerProfileById = async (id: string) => {
    await migrateBusinessImagesToLogo();
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid manager profile ID");
    }

    const profile = await ManagerProfile.findById(id);
    if (!profile) {
        throw new AppError(404, "Manager profile not found");
    }
    return profile;
};

const getManagerProfileByUserId = async (userId: string) => {
    await migrateBusinessImagesToLogo();
    if (!mongoose.isValidObjectId(userId)) {
        throw new AppError(400, "Invalid user ID");
    }

    const profile = await ManagerProfile.findOne({ userId });
    if (!profile) {
        throw new AppError(404, "Manager profile not found for this user");
    }
    return profile;
};

const getAllManagerProfiles = async () => {
    await migrateBusinessImagesToLogo();
    return ManagerProfile.find().sort({ createdAt: -1 }).exec();
};

const updateManagerProfile = async (id: string, payload: IManagerProfileUpdate) => {
    await migrateBusinessImagesToLogo();
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid manager profile ID");
    }

    const updateData: IManagerProfileUpdate = {};
    const allowedFields: (keyof IManagerProfileUpdate)[] = [
        "businessName",
        "businessDescription",
        "businessEmail",
        "businessPhone",
        "businessAddress",
        "businessLogo"
    ];

    for (const field of allowedFields) {
        if (payload[field] !== undefined) {
            Object.assign(updateData, { [field]: payload[field] });
        }
    }

    if (updateData.businessName !== undefined) {
        updateData.businessName = updateData.businessName.trim();
        if (!updateData.businessName) {
            throw new AppError(400, "Business name cannot be empty");
        }
    }

    const updatedProfile = await ManagerProfile.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
    });
    if (!updatedProfile) {
        throw new AppError(404, "Manager profile not found");
    }
    return updatedProfile;
};

const deleteManagerProfile = async (id: string) => {
    await migrateBusinessImagesToLogo();
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid manager profile ID");
    }

    const deletedProfile = await ManagerProfile.findByIdAndDelete(id);
    if (!deletedProfile) {
        throw new AppError(404, "Manager profile not found");
    }
    return deletedProfile;
};

export const ManagerProfileService = {
    createManagerProfile,
    getAllManagerProfiles,
    getManagerProfileById,
    getManagerProfileByUserId,
    updateManagerProfile,
    deleteManagerProfile,
};

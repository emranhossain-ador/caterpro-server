import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { IManagerProfile, IManagerProfileUpdate } from "./managerProfile.interface.js";
import { ManagerProfile } from "./managerProfile.model.js";

const createManagerProfile = async (payload: IManagerProfile) => {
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
        businessName,
        verificationStatus: payload.verificationStatus ?? "PENDING",
        isApproved: payload.verificationStatus === "APPROVED",
    });
};

const getManagerProfileById = async (id: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid manager profile ID");
    }

    const profile = await ManagerProfile.findById(id);
    if (!profile) {
        throw new AppError(404, "Manager profile not found");
    }
    return profile;
};

const updateManagerProfile = async (id: string, payload: IManagerProfileUpdate) => {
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
        "businessLogo",
        "businessImages",
        "verificationStatus",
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

    if (updateData.verificationStatus !== undefined) {
        updateData.isApproved = updateData.verificationStatus === "APPROVED";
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
    getManagerProfileById,
    updateManagerProfile,
    deleteManagerProfile,
};

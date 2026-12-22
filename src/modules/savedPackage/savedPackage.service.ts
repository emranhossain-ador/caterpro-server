import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { CateringPackage } from "../cateringPackage/cateringPackage.model.js";
import {
    ISavedPackageInput,
    ISavedPackageUpdate,
} from "./savedPackage.interface.js";
import { SavedPackage } from "./savedPackage.model.js";

const packageDetailsPopulation = {
    path: "packageId",
    match: { status: "PUBLISHED", availabilityStatus: { $ne: "UNAVAILABLE" } },
    populate: [{ path: "menuItems" }, { path: "categoryId" }],
};

const validateObjectId = (id: unknown, label: string): void => {
    if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id) || !mongoose.isValidObjectId(id)) {
        throw new AppError(400, `Invalid ${label}`);
    }
};

const createSavedPackage = async (payload: ISavedPackageInput) => {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new AppError(400, "A valid saved-package payload is required");
    }
    const userId = payload.userId;
    const packageId = payload.packageId;
    validateObjectId(userId, "userId");
    validateObjectId(packageId, "packageId");

    const cateringPackage = await CateringPackage.findOne({
        _id: packageId,
        status: "PUBLISHED",
        availabilityStatus: { $ne: "UNAVAILABLE" },
    });
    if (!cateringPackage) {
        throw new AppError(404, "Published and available catering package not found");
    }

    const existing = await SavedPackage.findOne({ userId, packageId });
    if (existing) {
        throw new AppError(409, "Package is already saved by this user");
    }

    try {
        const savedPackage = await SavedPackage.create({ userId, packageId });
        return SavedPackage.findById(savedPackage._id)
            .populate(packageDetailsPopulation)
            .exec();
    } catch (error) {
        if (error && typeof error === "object" && "code" in error && error.code === 11000) {
            throw new AppError(409, "Package is already saved by this user");
        }
        throw error;
    }
};

const getAllSavedPackages = async (userId: string) => {
    validateObjectId(userId, "userId");

    return SavedPackage.find({ userId })
        .populate(packageDetailsPopulation)
        .sort({ createdAt: -1 })
        .exec();
};

const getSavedPackagesByUserId = async (userId: string) => getAllSavedPackages(userId);

const getSavedPackageById = async (id: string, userId: string) => {
    validateObjectId(id, "saved package ID");
    validateObjectId(userId, "userId");

    const savedPackage = await SavedPackage.findOne({ _id: id, userId }).populate(packageDetailsPopulation);
    if (!savedPackage) {
        throw new AppError(404, "Saved package not found");
    }
    return savedPackage;
};

const updateSavedPackage = async (id: string, userId: string, payload: ISavedPackageUpdate) => {
    validateObjectId(id, "saved package ID");
    validateObjectId(userId, "userId");
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new AppError(400, "A valid update payload is required");
    }

    const updateData: ISavedPackageUpdate = {};
    if (payload.packageId !== undefined) {
        validateObjectId(payload.packageId, "packageId");
        const cateringPackage = await CateringPackage.exists({
            _id: payload.packageId,
            status: "PUBLISHED",
            availabilityStatus: { $ne: "UNAVAILABLE" },
        });
        if (!cateringPackage) {
            throw new AppError(404, "Published and available catering package not found");
        }
        const duplicate = await SavedPackage.exists({
            _id: { $ne: id },
            userId,
            packageId: payload.packageId,
        });
        if (duplicate) {
            throw new AppError(409, "Package is already saved by this user");
        }
        updateData.packageId = payload.packageId;
    }

    if (Object.keys(updateData).length === 0) {
        throw new AppError(400, "At least one valid field is required to update");
    }

    const savedPackage = await SavedPackage.findOneAndUpdate({ _id: id, userId }, updateData, {
        new: true,
        runValidators: true,
    }).populate(packageDetailsPopulation);
    if (!savedPackage) {
        throw new AppError(404, "Saved package not found");
    }
    return savedPackage;
};

const deleteSavedPackage = async (id: string, userId: string) => {
    validateObjectId(id, "saved package ID");
    validateObjectId(userId, "userId");

    const savedPackage = await SavedPackage.findOneAndDelete({ _id: id, userId });
    if (!savedPackage) {
        throw new AppError(404, "Saved package not found");
    }
    return savedPackage;
};

const deleteSavedPackageForUser = async (userId: string, packageId: string) => {
    validateObjectId(userId, "userId");
    validateObjectId(packageId, "packageId");

    const savedPackage = await SavedPackage.findOneAndDelete({ userId, packageId });
    if (!savedPackage) {
        throw new AppError(404, "Saved package not found for this user");
    }
    return savedPackage;
};

export const SavedPackageService = {
    createSavedPackage,
    getAllSavedPackages,
    getSavedPackagesByUserId,
    getSavedPackageById,
    updateSavedPackage,
    deleteSavedPackage,
    deleteSavedPackageForUser,
};

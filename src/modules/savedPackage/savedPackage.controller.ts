import { NextFunction, Request, Response } from "express";
import AppError from "../../errors/AppError.js";
import { SavedPackageService } from "./savedPackage.service.js";

const getRequestedUserId = (req: Request, res: Response): string => {
    if (res.locals.authUserRole !== "admin") return res.locals.authUserId;
    const userId = typeof req.query.userId === "string" ? req.query.userId : "";
    if (!userId) throw new AppError(400, "userId is required for admin lookups");
    return userId;
};

const createSavedPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid saved-package payload is required");
        }
        const result = await SavedPackageService.createSavedPackage({
            ...req.body,
            userId: res.locals.authUserId,
        });
        res.status(201).json({
            success: true,
            message: "Package saved successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllSavedPackages = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = getRequestedUserId(req, res);
        const result = await SavedPackageService.getAllSavedPackages(userId);
        res.status(200).json({
            success: true,
            message: "Saved packages fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getSavedPackagesByUserId = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
        if (res.locals.authUserRole !== "admin" && userId !== res.locals.authUserId) {
            throw new AppError(403, "You may only view your own saved packages");
        }
        const result = await SavedPackageService.getSavedPackagesByUserId(userId);
        res.status(200).json({
            success: true,
            message: "User saved packages fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getSavedPackageById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const userId = getRequestedUserId(req, res);
        const result = await SavedPackageService.getSavedPackageById(id, userId);
        res.status(200).json({
            success: true,
            message: "Saved package fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateSavedPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const userId = getRequestedUserId(req, res);
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid update payload is required");
        }
        const result = await SavedPackageService.updateSavedPackage(id, userId, req.body);
        res.status(200).json({
            success: true,
            message: "Saved package updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteSavedPackageForUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
        const packageId = Array.isArray(req.params.packageId) ? req.params.packageId[0] : req.params.packageId;
        if (userId !== res.locals.authUserId) {
            throw new AppError(403, "You may only remove your own saved packages");
        }
        const result = await SavedPackageService.deleteSavedPackageForUser(res.locals.authUserId, packageId);
        res.status(200).json({
            success: true,
            message: "Saved package removed successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteSavedPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const userId = getRequestedUserId(req, res);
        const result = await SavedPackageService.deleteSavedPackage(id, userId);
        res.status(200).json({
            success: true,
            message: "Saved package removed successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const SavedPackageController = {
    createSavedPackage,
    getAllSavedPackages,
    getSavedPackagesByUserId,
    getSavedPackageById,
    updateSavedPackage,
    deleteSavedPackage,
    deleteSavedPackageForUser,
};

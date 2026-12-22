import { NextFunction, Request, Response } from "express";
import AppError from "../../errors/AppError.js";
import { ManagerProfileService } from "./managerProfile.service.js";

const assertProfileOwnerOrAdmin = (profileUserId: unknown, res: Response) => {
    const ownerId = String(profileUserId ?? "");
    if (res.locals.authUserRole !== "admin" && ownerId !== res.locals.authUserId) {
        throw new AppError(403, "You may only access your own manager profile");
    }
};

const createManagerProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid manager profile payload is required");
        }
        const result = await ManagerProfileService.createManagerProfile({
            ...req.body,
            userId: res.locals.authUserId,
        });
        res.status(201).json({
            success: true,
            message: "Manager profile created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getManagerProfileById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await ManagerProfileService.getManagerProfileById(id);
        assertProfileOwnerOrAdmin(result.userId, res);
        res.status(200).json({
            success: true,
            message: "Manager profile fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getManagerProfileByUserId = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const userId = Array.isArray(req.params.userId) ? req.params.userId[0] : req.params.userId;
        if (res.locals.authUserRole !== "admin" && userId !== res.locals.authUserId) {
            throw new AppError(403, "You may only access your own manager profile");
        }
        const result = await ManagerProfileService.getManagerProfileByUserId(userId);
        res.status(200).json({
            success: true,
            message: "Manager profile fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllManagerProfiles = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await ManagerProfileService.getAllManagerProfiles();
        res.status(200).json({
            success: true,
            message: "Manager profiles fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateManagerProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const profile = await ManagerProfileService.getManagerProfileById(id);
        assertProfileOwnerOrAdmin(profile.userId, res);
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid manager profile update is required");
        }
        const result = await ManagerProfileService.updateManagerProfile(id, req.body);
        res.status(200).json({
            success: true,
            message: "Manager profile updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteManagerProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await ManagerProfileService.deleteManagerProfile(id);
        res.status(200).json({
            success: true,
            message: "Manager profile deleted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const ManagerProfileController = {
    createManagerProfile,
    getAllManagerProfiles,
    getManagerProfileById,
    getManagerProfileByUserId,
    updateManagerProfile,
    deleteManagerProfile,
};

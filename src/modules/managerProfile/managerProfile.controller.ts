import { NextFunction, Request, Response } from "express";
import { ManagerProfileService } from "./managerProfile.service.js";

const createManagerProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await ManagerProfileService.createManagerProfile(req.body);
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
        res.status(200).json({
            success: true,
            message: "Manager profile fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateManagerProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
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
    getManagerProfileById,
    updateManagerProfile,
    deleteManagerProfile,
};

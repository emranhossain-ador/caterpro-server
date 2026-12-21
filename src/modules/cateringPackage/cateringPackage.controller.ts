import { NextFunction, Request, Response } from "express";
import { CateringPackageService } from "./cateringPackage.service.js";

const createCateringPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await CateringPackageService.createCateringPackage(req.body);
        res.status(201).json({
            success: true,
            message: "Catering package created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllCateringPackages = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await CateringPackageService.getAllCateringPackages();
        res.status(200).json({
            success: true,
            message: "Catering packages fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getCateringPackageBySlug = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const slug = Array.isArray(req.params.slug) ? req.params.slug[0] : req.params.slug;
        const result = await CateringPackageService.getCateringPackageBySlug(slug);
        res.status(200).json({
            success: true,
            message: "Catering package fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getCateringPackageById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await CateringPackageService.getCateringPackageById(id);
        res.status(200).json({
            success: true,
            message: "Catering package fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateCateringPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await CateringPackageService.updateCateringPackage(id, req.body);
        res.status(200).json({
            success: true,
            message: "Catering package updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteCateringPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await CateringPackageService.deleteCateringPackage(id);
        res.status(200).json({
            success: true,
            message: "Catering package deleted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const CateringPackageController = {
    createCateringPackage,
    getAllCateringPackages,
    getCateringPackageBySlug,
    getCateringPackageById,
    updateCateringPackage,
    deleteCateringPackage,
};

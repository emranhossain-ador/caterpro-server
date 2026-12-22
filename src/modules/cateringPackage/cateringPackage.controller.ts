import { NextFunction, Request, Response } from "express";
import AppError from "../../errors/AppError.js";
import { BookingService } from "../booking/booking.service.js";
import { ManagerProfileService } from "../managerProfile/managerProfile.service.js";
import { CateringPackageService } from "./cateringPackage.service.js";

const currentManagerProfileId = async (res: Response) => {
    const profile = await ManagerProfileService.getManagerProfileByUserId(res.locals.authUserId);
    return profile._id.toString();
};

const assertPackageOwnerOrAdmin = async (managerId: unknown, res: Response) => {
    if (res.locals.authUserRole === "admin") return;
    const ownerId = typeof managerId === "string" ? managerId : String(managerId ?? "");
    if (ownerId !== await currentManagerProfileId(res)) {
        throw new AppError(403, "You may only manage your own catering packages");
    }
};

const createCateringPackage = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid catering package payload is required");
        }
        const managerId = await currentManagerProfileId(res);
        const result = await CateringPackageService.createCateringPackage({
            ...req.body,
            managerId,
        });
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
        const managerId = res.locals.authUserRole === "admin"
            ? undefined
            : await currentManagerProfileId(res);
        const result = await CateringPackageService.getAllCateringPackages(managerId);
        res.status(200).json({
            success: true,
            message: "Catering packages fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getPublicCateringPackages = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const numberParam = (value: unknown, name: string) => {
            if (value === undefined) return undefined;
            if (typeof value !== "string" || !value.trim()) return undefined;
            const parsed = Number(value);
            if (!Number.isFinite(parsed)) {
                throw new AppError(400, `${name} must be a number`);
            }
            return parsed;
        };
        const rawSort = typeof req.query.sort === "string" ? req.query.sort : undefined;
        if (rawSort && rawSort !== "asc" && rawSort !== "desc") {
            throw new AppError(400, "sort must be asc or desc");
        }

        const result = await CateringPackageService.getPublicCateringPackages({
            search: typeof req.query.search === "string" ? req.query.search : undefined,
            categoryId: typeof req.query.categoryId === "string" ? req.query.categoryId : undefined,
            minPrice: numberParam(req.query.minPrice, "minPrice"),
            maxPrice: numberParam(req.query.maxPrice, "maxPrice"),
            featuredOnly: req.query.featuredOnly === "true",
            sort: rawSort as "asc" | "desc" | undefined,
            page: numberParam(req.query.page, "page"),
            pageSize: numberParam(req.query.pageSize, "pageSize"),
        });

        res.status(200).json({
            success: true,
            message: "Published catering packages fetched successfully",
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

const checkPackageAvailability = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const packageId = Array.isArray(req.params.packageId) ? req.params.packageId[0] : req.params.packageId;
        const result = await BookingService.checkPackageAvailability(
            packageId,
            req.query.date,
            req.query.startTime,
            req.query.endTime,
        );
        // Shape matches the availability contract: { success, available, message }.
        res.status(200).json({
            success: true,
            available: result.available,
            message: result.message,
        });
    } catch (error) {
        next(error);
    }
};

const getPackageSchedule = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const packageId = Array.isArray(req.params.packageId) ? req.params.packageId[0] : req.params.packageId;
        const result = await BookingService.getPackageReservedSlots(packageId, req.query.date);
        res.status(200).json({
            success: true,
            message: "Reserved package times fetched successfully",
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
        await assertPackageOwnerOrAdmin(result.managerId, res);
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
        const existing = await CateringPackageService.getCateringPackageById(id);
        await assertPackageOwnerOrAdmin(existing.managerId, res);
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid catering package update is required");
        }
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
        const existing = await CateringPackageService.getCateringPackageById(id);
        await assertPackageOwnerOrAdmin(existing.managerId, res);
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
    getPublicCateringPackages,
    getCateringPackageBySlug,
    checkPackageAvailability,
    getPackageSchedule,
    getCateringPackageById,
    updateCateringPackage,
    deleteCateringPackage,
};

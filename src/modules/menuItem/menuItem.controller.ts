import { NextFunction, Request, Response } from "express";
import AppError from "../../errors/AppError.js";
import { ManagerProfileService } from "../managerProfile/managerProfile.service.js";
import { MenuItemService } from "./menuItem.service.js";

const currentManagerProfileId = async (res: Response) => {
    const profile = await ManagerProfileService.getManagerProfileByUserId(res.locals.authUserId);
    return profile._id.toString();
};

const assertMenuItemOwnerOrAdmin = async (managerId: unknown, res: Response) => {
    if (res.locals.authUserRole === "admin") return;
    if (String(managerId ?? "") !== await currentManagerProfileId(res)) {
        throw new AppError(403, "You may only manage your own menu items");
    }
};

const createMenuItem = async (req: Request, res: Response, next: NextFunction) => {
    try {
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid menu item payload is required");
        }
        const manager = await currentManagerProfileId(res);
        const result = await MenuItemService.createMenuItem({ ...req.body, manager });
        res.status(201).json({
            success: true,
            message: "Menu item created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllMenuItems = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const managerId = res.locals.authUserRole === "admin"
            ? (typeof req.query.manager === "string" ? req.query.manager : undefined)
            : await currentManagerProfileId(res);
        const result = await MenuItemService.getAllMenuItems(managerId);
        res.status(200).json({
            success: true,
            message: "Menu items fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getMenuItemById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await MenuItemService.getMenuItemById(id);
        await assertMenuItemOwnerOrAdmin(result.manager, res);
        res.status(200).json({
            success: true,
            message: "Menu item fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateMenuItem = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const existing = await MenuItemService.getMenuItemById(id);
        await assertMenuItemOwnerOrAdmin(existing.manager, res);
        if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
            throw new AppError(400, "A valid menu item update is required");
        }
        const result = await MenuItemService.updateMenuItem(id, req.body);
        res.status(200).json({
            success: true,
            message: "Menu item updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteMenuItem = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const existing = await MenuItemService.getMenuItemById(id);
        await assertMenuItemOwnerOrAdmin(existing.manager, res);
        const result = await MenuItemService.deleteMenuItem(id);
        res.status(200).json({
            success: true,
            message: "Menu item deleted successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const MenuItemController = {
    createMenuItem,
    getAllMenuItems,
    getMenuItemById,
    updateMenuItem,
    deleteMenuItem,
};

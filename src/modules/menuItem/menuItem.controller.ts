import { NextFunction, Request, Response } from "express";
import { MenuItemService } from "./menuItem.service.js";

const createMenuItem = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await MenuItemService.createMenuItem(req.body);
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
        const managerId = typeof req.query.manager === "string" ? req.query.manager : undefined;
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

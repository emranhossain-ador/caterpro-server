import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { CateringPackage } from "../cateringPackage/cateringPackage.model.js";
import { ManagerProfile } from "../managerProfile/managerProfile.model.js";
import { IMenuItemInput, IMenuItemUpdate, MenuCategory } from "./menuItem.interface.js";
import { MenuItem } from "./menuItem.model.js";

const validateManagerId = (managerId: string): void => {
    if (!mongoose.isValidObjectId(managerId)) {
        throw new AppError(400, "Invalid manager ID");
    }
};

const createMenuItem = async (payload: IMenuItemInput) => {
    const managerId = String(payload.manager ?? "");
    validateManagerId(managerId);

    if (!await ManagerProfile.exists({ _id: managerId })) {
        throw new AppError(404, "Manager profile not found");
    }

    const name = payload.name?.trim();
    if (!name) {
        throw new AppError(400, "Menu item name is required");
    }
    if (!Object.values(MenuCategory).includes(payload.category)) {
        throw new AppError(400, "Invalid menu item category");
    }

    return MenuItem.create({
        ...payload,
        manager: new mongoose.Types.ObjectId(managerId),
        name,
    });
};

const getAllMenuItems = async (managerId?: string) => {
    if (managerId !== undefined) {
        validateManagerId(managerId);
        return MenuItem.find({ manager: managerId }).sort({ createdAt: -1 }).exec();
    }
    return MenuItem.find().sort({ createdAt: -1 }).exec();
};

const getMenuItemById = async (id: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid menu item ID");
    }

    const menuItem = await MenuItem.findById(id);
    if (!menuItem) {
        throw new AppError(404, "Menu item not found");
    }
    return menuItem;
};

const updateMenuItem = async (id: string, payload: IMenuItemUpdate) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid menu item ID");
    }

    const updateData: IMenuItemUpdate = {};
    const allowedFields: (keyof IMenuItemUpdate)[] = [
        "name",
        "description",
        "image",
        "category",
        "isAvailable",
    ];
    for (const field of allowedFields) {
        if (payload[field] !== undefined) {
            Object.assign(updateData, { [field]: payload[field] });
        }
    }

    if (updateData.name !== undefined) {
        updateData.name = updateData.name.trim();
        if (!updateData.name) {
            throw new AppError(400, "Menu item name cannot be empty");
        }
    }
    if (
        updateData.category !== undefined
        && !Object.values(MenuCategory).includes(updateData.category)
    ) {
        throw new AppError(400, "Invalid menu item category");
    }

    const updatedMenuItem = await MenuItem.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
    });
    if (!updatedMenuItem) {
        throw new AppError(404, "Menu item not found");
    }
    return updatedMenuItem;
};

const deleteMenuItem = async (id: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid menu item ID");
    }

    const menuItem = await MenuItem.findById(id);
    if (!menuItem) {
        throw new AppError(404, "Menu item not found");
    }

    if (await CateringPackage.exists({ menuItems: menuItem._id })) {
        throw new AppError(409, "Menu item is selected by a catering package");
    }

    const deletedMenuItem = await MenuItem.findByIdAndDelete(id);
    if (!deletedMenuItem) {
        throw new AppError(404, "Menu item not found");
    }
    return deletedMenuItem;
};

export const MenuItemService = {
    createMenuItem,
    getAllMenuItems,
    getMenuItemById,
    updateMenuItem,
    deleteMenuItem,
};

import { Types } from "mongoose";

export enum MenuCategory {
    APPETIZER = "APPETIZER",
    MAIN_COURSE = "MAIN_COURSE",
    DESSERT = "DESSERT",
    BEVERAGE = "BEVERAGE",
}

export interface IMenuItem {
    manager: Types.ObjectId;
    name: string;
    description?: string;
    image?: string;
    category: MenuCategory;
    isAvailable?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
}

export interface IMenuItemInput {
    manager: string;
    name: string;
    description?: string;
    image?: string;
    category: MenuCategory;
    isAvailable?: boolean;
}

export type IMenuItemUpdate = Partial<
    Omit<IMenuItem, "manager" | "createdAt" | "updatedAt">
>;

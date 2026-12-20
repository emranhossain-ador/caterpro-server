import { NextFunction, Request, Response } from "express";
import { CategoryService } from "./category.service.js";

const createCategory = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await CategoryService.createCategory(req.body);

        res.status(201).json({
            success: true,
            message: "Category created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getAllCategories = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await CategoryService.getAllCategories();

        res.status(200).json({
            success: true,
            message: "Categories fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const CategoryController = {
    createCategory,
    getAllCategories,
};

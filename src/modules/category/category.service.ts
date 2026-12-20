
import AppError from "../../errors/AppError.js";
import { Category } from "./category.model.js";
import { ICategory } from "./CategoryIn.js";

const createCategory = async (payload: ICategory) => {
    const name = payload.name?.trim();
    const suppliedSlug = payload.slug?.trim();

    if (!name) {
        throw new AppError(400, "Category name is required");
    }

    const slug = suppliedSlug || name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");

    if (!slug) {
        throw new AppError(400, "Category slug is required");
    }

    const existingCategory = await Category.findOne({
        $or: [{ name }, { slug }],
    });
    if (existingCategory) {
        throw new AppError(409, "Category with this name or slug already exists");
    }

    return Category.create({
        ...payload,
        name,
        slug,
    });
};

// Handle get all category 
const getAllCategories = async () => {
    const result = await Category.find().sort({ createdAt: -1 }).limit(10).exec();
    return result;
}



export const CategoryService = {
    createCategory,
    getAllCategories,
}
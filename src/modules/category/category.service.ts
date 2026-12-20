
import AppError from "../../errors/AppError.js";
import mongoose from "mongoose";
import { Category } from "./category.model.js";
import { ICategory, ICategoryUpdate } from "./CategoryIn.js";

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

const updateCategory = async (id: string, payload: ICategoryUpdate) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid category ID");
    }

    const existingCategory = await Category.findById(id);
    if (!existingCategory) {
        throw new AppError(404, "Category not found");
    }

    const updateData: ICategoryUpdate = { ...payload };
    if (payload.name !== undefined) {
        const name = payload.name.trim();
        if (!name) {
            throw new AppError(400, "Category name is required");
        }
        updateData.name = name;
    }

    if (payload.slug !== undefined) {
        const slug = payload.slug.trim();
        if (!slug) {
            throw new AppError(400, "Category slug is required");
        }
        updateData.slug = slug;
    } else if (payload.name !== undefined) {
        updateData.slug = payload.name
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
    }

    if (updateData.name || updateData.slug) {
        const duplicateCategory = await Category.findOne({
            _id: { $ne: id },
            $or: [
                ...(updateData.name ? [{ name: updateData.name }] : []),
                ...(updateData.slug ? [{ slug: updateData.slug }] : []),
            ],
        });
        if (duplicateCategory) {
            throw new AppError(409, "Category with this name or slug already exists");
        }
    }

    const updatedCategory = await Category.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
    });
    return updatedCategory;
};

const deleteCategory = async (id: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid category ID");
    }

    const deletedCategory = await Category.findByIdAndDelete(id);
    if (!deletedCategory) {
        throw new AppError(404, "Category not found");
    }
    return deletedCategory;
};


export const CategoryService = {
    createCategory,
    getAllCategories,
    updateCategory,
    deleteCategory,
}
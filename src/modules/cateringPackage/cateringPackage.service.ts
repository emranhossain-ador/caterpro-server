import mongoose from "mongoose";
import AppError from "../../errors/AppError.js";
import { Category } from "../category/category.model.js";
import { ManagerProfile } from "../managerProfile/managerProfile.model.js";
import { MenuItem } from "../menuItem/menuItem.model.js";
import {
    ICateringPackageInput,
    ICateringPackageUpdate,
} from "./cateringPackage.interface.js";
import { CateringPackage } from "./cateringPackage.model.js";

const createSlug = (name: string): string => name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const normalizeImages = (images: unknown): string[] => {
    if (images === undefined || images === null) {
        return [];
    }
    if (!Array.isArray(images)) {
        throw new AppError(400, "images must be an array of image URLs");
    }

    const cleaned: string[] = [];
    const seen = new Set<string>();
    for (const entry of images) {
        if (typeof entry !== "string") {
            throw new AppError(400, "Each image must be a URL string");
        }
        const trimmed = entry.trim();
        if (!trimmed || seen.has(trimmed)) {
            continue;
        }
        seen.add(trimmed);
        cleaned.push(trimmed);
    }

    return cleaned;
};

/** Validates an optional buffer value (minutes) and falls back to the default when omitted. */
const normalizeBufferMinutes = (value: number | undefined, field: string, fallback = 60): number => {
    if (value === undefined || value === null) {
        return fallback;
    }
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 24 * 60) {
        throw new AppError(400, `${field} must be an integer between 0 and 1440 (minutes)`);
    }
    return value;
};

const validateGuestRange = (minimumGuests: number, maximumGuests: number): void => {
    if (!Number.isInteger(minimumGuests) || minimumGuests < 1) {
        throw new AppError(400, "minimumGuests must be a positive integer");
    }
    if (!Number.isInteger(maximumGuests) || maximumGuests < 1) {
        throw new AppError(400, "maximumGuests must be a positive integer");
    }
    if (maximumGuests < minimumGuests) {
        throw new AppError(400, "maximumGuests cannot be less than minimumGuests");
    }
};

const validateReferences = async (managerId: string, categoryId: string): Promise<void> => {
    if (!mongoose.isValidObjectId(managerId)) {
        throw new AppError(400, "Invalid managerId");
    }
    if (!mongoose.isValidObjectId(categoryId)) {
        throw new AppError(400, "Invalid categoryId");
    }

    const [manager, category] = await Promise.all([
        ManagerProfile.exists({ _id: managerId }),
        Category.exists({ _id: categoryId }),
    ]);

    if (!manager) {
        throw new AppError(404, "Manager profile not found");
    }
    if (!category) {
        throw new AppError(404, "Category not found");
    }
};

const validateMenuItemIds = async (
    menuItemIds: unknown,
    managerId: string,
): Promise<mongoose.Types.ObjectId[]> => {
    if (menuItemIds === undefined) {
        return [];
    }
    if (!Array.isArray(menuItemIds)) {
        throw new AppError(400, "menuItems must be an array of menu item IDs");
    }

    const uniqueIds = [...new Set(menuItemIds.map((id) => String(id)))];
    if (uniqueIds.some((id) => !mongoose.isValidObjectId(id))) {
        throw new AppError(400, "menuItems must contain valid menu item IDs");
    }

    if (uniqueIds.length > 0) {
        const matchingItems = await MenuItem.countDocuments({
            _id: { $in: uniqueIds },
            manager: managerId,
        });
        if (matchingItems !== uniqueIds.length) {
            throw new AppError(400, "Each selected menu item must belong to this package's manager");
        }
    }

    return uniqueIds.map((id) => new mongoose.Types.ObjectId(id));
};

const createCateringPackage = async (payload: ICateringPackageInput) => {
    const name = payload.name?.trim();
    if (!name) {
        throw new AppError(400, "Package name is required");
    }

    const managerId = String(payload.managerId ?? "");
    const categoryId = String(payload.categoryId ?? "");
    await validateReferences(managerId, categoryId);

    validateGuestRange(payload.minimumGuests, payload.maximumGuests);
    const preparationBufferMinutes = normalizeBufferMinutes(payload.preparationBufferMinutes, "preparationBufferMinutes");
    const cleanupBufferMinutes = normalizeBufferMinutes(payload.cleanupBufferMinutes, "cleanupBufferMinutes");
    const menuItems = await validateMenuItemIds(payload.menuItems, managerId);

    const slug = payload.slug?.trim() || createSlug(name);
    if (!slug) {
        throw new AppError(400, "A valid package slug is required");
    }

    const duplicate = await CateringPackage.findOne({ managerId, slug });
    if (duplicate) {
        throw new AppError(409, "This manager already has a package with that slug");
    }

    return CateringPackage.create({
        ...payload,
        managerId,
        categoryId,
        name,
        slug,
        images: normalizeImages(payload.images),
        menuItems,
        preparationBufferMinutes,
        cleanupBufferMinutes,
    });
};

const getAllCateringPackages = async (managerId?: string) => {
    const filter = managerId ? { managerId } : {};
    return CateringPackage.find(filter)
        .populate("menuItems")
        .sort({ createdAt: -1 })
        .exec();
};

const getPublicCateringPackages = async (filters: {
    search?: string;
    categoryId?: string;
    minPrice?: number;
    maxPrice?: number;
    featuredOnly?: boolean;
    sort?: "asc" | "desc";
    page?: number;
    pageSize?: number;
}) => {
    const query: {
        status: "PUBLISHED";
        availabilityStatus: { $ne: "UNAVAILABLE" };
        name?: { $regex: string; $options: "i" };
        categoryId?: string;
        pricePerPerson?: { $gte?: number; $lte?: number };
        isFeatured?: boolean;
    } = {
        status: "PUBLISHED",
        availabilityStatus: { $ne: "UNAVAILABLE" },
    };

    const search = filters.search?.trim().slice(0, 100);
    if (search) {
        const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        query.name = { $regex: escaped, $options: "i" };
    }

    if (filters.featuredOnly) {
        query.isFeatured = true;
    }

    if (filters.categoryId) {
        if (!mongoose.isValidObjectId(filters.categoryId)) {
            throw new AppError(400, "Invalid categoryId");
        }
        query.categoryId = filters.categoryId;
    }

    const { minPrice, maxPrice } = filters;
    if (minPrice !== undefined && (!Number.isFinite(minPrice) || minPrice < 0)) {
        throw new AppError(400, "minPrice must be a non-negative number");
    }
    if (maxPrice !== undefined && (!Number.isFinite(maxPrice) || maxPrice < 0)) {
        throw new AppError(400, "maxPrice must be a non-negative number");
    }
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
        throw new AppError(400, "minPrice cannot be greater than maxPrice");
    }
    if (minPrice !== undefined || maxPrice !== undefined) {
        query.pricePerPerson = {
            ...(minPrice !== undefined ? { $gte: minPrice } : {}),
            ...(maxPrice !== undefined ? { $lte: maxPrice } : {}),
        };
    }

    const pageSize = Math.min(Math.max(Math.floor(filters.pageSize ?? 9), 1), 50);
    const requestedPage = Math.max(Math.floor(filters.page ?? 1), 1);
    const total = await CateringPackage.countDocuments(query);
    const totalPages = Math.ceil(total / pageSize);
    const page = Math.min(requestedPage, Math.max(totalPages, 1));
    const sort: Record<string, 1 | -1> = filters.sort === "asc"
        ? { pricePerPerson: 1, _id: 1 }
        : filters.sort === "desc"
          ? { pricePerPerson: -1, _id: 1 }
          : { createdAt: -1 };

    const items = await CateringPackage.find(query)
        .populate("categoryId", "name slug")
        .sort(sort)
        .skip((page - 1) * pageSize)
        .limit(pageSize)
        .exec();

    return { items, total, page, pageSize, totalPages };
};

const getCateringPackageById = async (id: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid catering package ID");
    }

    const result = await CateringPackage.findById(id).populate("menuItems");
    if (!result) {
        throw new AppError(404, "Catering package not found");
    }
    return result;
};

const getCateringPackageBySlug = async (slug: string) => {
    const result = await CateringPackage.findOne({
        slug: slug.trim(),
        status: "PUBLISHED",
        availabilityStatus: { $ne: "UNAVAILABLE" },
    })
        .populate("categoryId", "name slug")
        .populate("managerId", "businessName businessDescription businessPhone businessAddress businessLogo")
        .populate("menuItems", "name description image category isAvailable");

    if (!result) {
        throw new AppError(404, "Catering package not found");
    }
    return result;
};

const updateCateringPackage = async (id: string, payload: ICateringPackageUpdate) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid catering package ID");
    }

    const existing = await CateringPackage.findById(id);
    if (!existing) {
        throw new AppError(404, "Catering package not found");
    }

    const updateData: ICateringPackageUpdate = {};
    const allowedFields: (keyof ICateringPackageUpdate)[] = [
        "categoryId",
        "name",
        "slug",
        "description",
        "images",
        "pricePerPerson",
        "minimumGuests",
        "maximumGuests",
        "estimatedPreparationTime",
        "preparationBufferMinutes",
        "cleanupBufferMinutes",
        "menuItems",
        "features",
        "isFeatured",
        "availabilityStatus",
        "status",
    ];

    for (const field of allowedFields) {
        if (payload[field] !== undefined) {
            Object.assign(updateData, { [field]: payload[field] });
        }
    }

    if (updateData.categoryId !== undefined) {
        const categoryId = String(updateData.categoryId);
        if (!mongoose.isValidObjectId(categoryId)) {
            throw new AppError(400, "Invalid categoryId");
        }
        if (!await Category.exists({ _id: categoryId })) {
            throw new AppError(404, "Category not found");
        }
    }

    if (updateData.name !== undefined) {
        updateData.name = updateData.name.trim();
        if (!updateData.name) {
            throw new AppError(400, "Package name cannot be empty");
        }
        if (updateData.slug === undefined) {
            updateData.slug = createSlug(updateData.name);
        }
    }

    if (updateData.slug !== undefined) {
        updateData.slug = updateData.slug.trim();
        if (!updateData.slug) {
            throw new AppError(400, "Package slug cannot be empty");
        }
    }

    if (updateData.images !== undefined) {
        updateData.images = normalizeImages(updateData.images);
    }

    if (payload.menuItems !== undefined) {
        updateData.menuItems = await validateMenuItemIds(payload.menuItems, String(existing.managerId));
    }

    const minimumGuests = updateData.minimumGuests ?? existing.minimumGuests;
    const maximumGuests = updateData.maximumGuests ?? existing.maximumGuests;
    validateGuestRange(minimumGuests, maximumGuests);

    if (updateData.preparationBufferMinutes !== undefined) {
        updateData.preparationBufferMinutes = normalizeBufferMinutes(updateData.preparationBufferMinutes, "preparationBufferMinutes");
    }
    if (updateData.cleanupBufferMinutes !== undefined) {
        updateData.cleanupBufferMinutes = normalizeBufferMinutes(updateData.cleanupBufferMinutes, "cleanupBufferMinutes");
    }

    if (updateData.slug !== undefined) {
        const duplicate = await CateringPackage.findOne({
            _id: { $ne: id },
            managerId: existing.managerId,
            slug: updateData.slug,
        });
        if (duplicate) {
            throw new AppError(409, "This manager already has a package with that slug");
        }
    }

    return CateringPackage.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
    }).populate("menuItems");
};

const deleteCateringPackage = async (id: string) => {
    if (!mongoose.isValidObjectId(id)) {
        throw new AppError(400, "Invalid catering package ID");
    }

    const result = await CateringPackage.findByIdAndDelete(id);
    if (!result) {
        throw new AppError(404, "Catering package not found");
    }
    return result;
};

export const CateringPackageService = {
    createCateringPackage,
    getAllCateringPackages,
    getPublicCateringPackages,
    getCateringPackageById,
    getCateringPackageBySlug,
    updateCateringPackage,
    deleteCateringPackage,
};

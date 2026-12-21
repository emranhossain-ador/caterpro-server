import { Types } from "mongoose";

export type PackageStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type AvailabilityStatus = "AVAILABLE" | "UNAVAILABLE";

export interface ICateringMenuItem {
    name: string;
    description?: string;
    category?: string;
    image?: string;
    isVegetarian?: boolean;
    isAvailable?: boolean;
}

export interface ICateringPackage {
    managerId: Types.ObjectId;
    categoryId: Types.ObjectId;
    name: string;
    slug: string;
    description?: string;
    images?: string[];
    pricePerPerson: number;
    minimumGuests: number;
    maximumGuests: number;
    estimatedPreparationTime: number;
    menuItems?: ICateringMenuItem[];
    features?: string[];
    isFeatured?: boolean;
    availabilityStatus?: AvailabilityStatus;
    status?: PackageStatus;
    createdAt?: Date;
    updatedAt?: Date;
}

export type ICateringPackageInput = Omit<ICateringPackage, "slug"> & {
    slug?: string;
};

export type ICateringPackageUpdate = Partial<
    Omit<ICateringPackage, "managerId" | "createdAt" | "updatedAt">
>;

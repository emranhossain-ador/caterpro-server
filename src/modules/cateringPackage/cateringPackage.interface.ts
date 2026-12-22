import { Types } from "mongoose";

export type PackageStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type AvailabilityStatus = "AVAILABLE" | "UNAVAILABLE";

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
    /** Minutes of preparation buffer before the event start that keep the slot blocked for other bookings. */
    preparationBufferMinutes: number;
    /** Minutes of cleanup buffer after the event end that keep the slot blocked for other bookings. */
    cleanupBufferMinutes: number;
    menuItems?: Types.ObjectId[];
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

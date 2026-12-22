import { Types } from "mongoose";

export interface ISavedPackage {
    userId: Types.ObjectId;
    packageId: Types.ObjectId;
    createdAt?: Date;
    updatedAt?: Date;
}

export interface ISavedPackageInput {
    userId: string;
    packageId: string;
}

export type ISavedPackageUpdate = Partial<Pick<ISavedPackageInput, "packageId">>;

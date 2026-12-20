import { Types } from "mongoose";

export type VerificationStatus = "PENDING" | "APPROVED" | "REJECTED";

export interface IManagerProfile {
    userId: Types.ObjectId;
    businessName: string;
    businessDescription?: string;
    businessEmail?: string;
    businessPhone?: string;
    businessAddress?: string;
    businessLogo?: string;
    businessImages?: string[];
    verificationStatus?: VerificationStatus;
    isApproved?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
}

export type IManagerProfileUpdate = Partial<
    Omit<IManagerProfile, "userId" | "createdAt" | "updatedAt">
>;

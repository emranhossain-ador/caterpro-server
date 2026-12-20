export interface ICategory {
    _id?: string;
    name: string;
    slug: string;
    description?: string;
    image?: string;
    isActive?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
}

export type ICategoryUpdate = Partial<Omit<ICategory, "_id" | "createdAt" | "updatedAt">>;
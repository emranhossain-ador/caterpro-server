import mongoose, { Schema } from "mongoose";
import { ICategory } from "./CategoryIn.js";

const categorySchema = new Schema<ICategory>({
    name: {
        type: String,
        required: true,
        unique: true
    },
    slug: {
        type: String,
        required: true,
        unique: true
    },
    description: String,
    image: String,
    isActive: {
        type: Boolean,
        default: true
    }
}, {
    timestamps: true
});

export const Category = mongoose.model('Category', categorySchema);
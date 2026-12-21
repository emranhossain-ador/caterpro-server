import mongoose, { Schema } from "mongoose";
import { IMenuItem, MenuCategory } from "./menuItem.interface.js";

const menuItemSchema = new Schema<IMenuItem>(
    {
        manager: {
            type: Schema.Types.ObjectId,
            ref: "ManagerProfile",
            required: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
        },
        description: {
            type: String,
            trim: true,
        },
        image: {
            type: String,
            trim: true,
        },
        category: {
            type: String,
            enum: Object.values(MenuCategory),
            required: true,
        },
        isAvailable: {
            type: Boolean,
            default: true,
        },
    },
    { timestamps: true },
);

menuItemSchema.index({ manager: 1, name: 1 });

export const MenuItem = mongoose.model<IMenuItem>("MenuItem", menuItemSchema);

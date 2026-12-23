import { CateringPackage } from "../cateringPackage/cateringPackage.model.js";
import { MenuItem } from "../menuItem/menuItem.model.js";
import type { AssistantPackageCandidate } from "./assistant.interface.js";

type LeanMenuItem = { name?: string; category?: string; description?: string };

type PopulatedPackage = {
    _id: unknown;
    name: string;
    slug: string;
    description?: string;
    pricePerPerson: number;
    minimumGuests: number;
    maximumGuests: number;
    isFeatured?: boolean;
    categoryId?: { name?: string } | null;
    menuItems?: unknown[];
};

/**
 * Loads only bookable packages (published and not marked unavailable) so the
 * assistant can never recommend a hidden or unavailable listing.
 */
export const loadAssistantCatalog = async (): Promise<AssistantPackageCandidate[]> => {
    const packages = await CateringPackage.find({
        status: "PUBLISHED",
        availabilityStatus: { $ne: "UNAVAILABLE" },
    })
        .populate("categoryId", "name")
        .populate("menuItems", "name category description")
        .limit(100)
        .lean<PopulatedPackage[]>();

    const menuItemIds = packages.flatMap((pkg) => (pkg.menuItems ?? []).filter((item) => !item || typeof item !== "object"));
    const menuItemsById = new Map<string, { name: string; category: string; description: string }>();
    if (menuItemIds.length) {
        const menuItems = await MenuItem.find({ _id: { $in: menuItemIds } }).select("name category description").lean();
        for (const item of menuItems) {
            menuItemsById.set(String(item._id), {
                name: item.name,
                category: item.category,
                description: item.description ?? "",
            });
        }
    }

    return packages.map((pkg) => ({
        id: String(pkg._id),
        slug: pkg.slug,
        name: pkg.name,
        categoryName: pkg.categoryId?.name ?? "Catering",
        description: pkg.description ?? "",
        pricePerPerson: pkg.pricePerPerson,
        minimumGuests: pkg.minimumGuests,
        maximumGuests: pkg.maximumGuests,
        isFeatured: Boolean(pkg.isFeatured),
        menuItems: (pkg.menuItems ?? []).flatMap((item) => {
            if (item && typeof item === "object") {
                const populated = item as LeanMenuItem;
                if (!populated.name) return [];
                return [{
                    name: populated.name,
                    category: populated.category ?? "Menu",
                    description: populated.description ?? "",
                }];
            }
            const resolved = menuItemsById.get(String(item));
            return resolved ? [resolved] : [];
        }),
    }));
};

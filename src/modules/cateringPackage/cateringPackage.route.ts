import { Router } from "express";
import { CateringPackageController } from "./cateringPackage.controller.js";

const router = Router();

router.post("/", CateringPackageController.createCateringPackage);
router.get("/", CateringPackageController.getAllCateringPackages);
router.get("/public", CateringPackageController.getPublicCateringPackages);
router.get("/slug/:slug", CateringPackageController.getCateringPackageBySlug);
router.get("/:id", CateringPackageController.getCateringPackageById);
router.patch("/:id", CateringPackageController.updateCateringPackage);
router.delete("/:id", CateringPackageController.deleteCateringPackage);

export const CateringPackageRouters = router;

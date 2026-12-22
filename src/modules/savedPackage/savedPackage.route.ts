import { Router } from "express";
import { SavedPackageController } from "./savedPackage.controller.js";

const router = Router();

router.post("/", SavedPackageController.createSavedPackage);
router.get("/", SavedPackageController.getAllSavedPackages);
router.get("/user/:userId", SavedPackageController.getSavedPackagesByUserId);
router.delete("/user/:userId/package/:packageId", SavedPackageController.deleteSavedPackageForUser);
router.get("/:id", SavedPackageController.getSavedPackageById);
router.patch("/:id", SavedPackageController.updateSavedPackage);
router.delete("/:id", SavedPackageController.deleteSavedPackage);

export const SavedPackageRouters = router;

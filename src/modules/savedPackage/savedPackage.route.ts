import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { authorizeRoles } from "../../middlewares/authorizeRoles.js";
import { SavedPackageController } from "./savedPackage.controller.js";

const router = Router();

router.use(authenticateJWT);
router.post("/", authorizeRoles("customer"), SavedPackageController.createSavedPackage);
router.get("/", authorizeRoles("customer", "admin"), SavedPackageController.getAllSavedPackages);
router.get("/user/:userId", authorizeRoles("customer", "admin"), SavedPackageController.getSavedPackagesByUserId);
router.delete("/user/:userId/package/:packageId", authorizeRoles("customer"), SavedPackageController.deleteSavedPackageForUser);
router.get("/:id", authorizeRoles("customer", "admin"), SavedPackageController.getSavedPackageById);
router.patch("/:id", authorizeRoles("customer", "admin"), SavedPackageController.updateSavedPackage);
router.delete("/:id", authorizeRoles("customer", "admin"), SavedPackageController.deleteSavedPackage);

export const SavedPackageRouters = router;

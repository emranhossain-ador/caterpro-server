import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { authorizeRoles } from "../../middlewares/authorizeRoles.js";
import { CateringPackageController } from "./cateringPackage.controller.js";

const router = Router();

router.get("/public", CateringPackageController.getPublicCateringPackages);
router.get("/slug/:slug", CateringPackageController.getCateringPackageBySlug);
router.use(authenticateJWT);
router.post("/", authorizeRoles("manager"), CateringPackageController.createCateringPackage);
router.get("/", authorizeRoles("manager", "admin"), CateringPackageController.getAllCateringPackages);
router.get("/:id", authorizeRoles("manager", "admin"), CateringPackageController.getCateringPackageById);
router.patch("/:id", authorizeRoles("manager", "admin"), CateringPackageController.updateCateringPackage);
router.delete("/:id", authorizeRoles("manager", "admin"), CateringPackageController.deleteCateringPackage);

export const CateringPackageRouters = router;

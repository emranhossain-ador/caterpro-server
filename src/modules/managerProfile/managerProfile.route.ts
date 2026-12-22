import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { authorizeRoles } from "../../middlewares/authorizeRoles.js";
import { ManagerProfileController } from "./managerProfile.controller.js";

const router = Router();

router.use(authenticateJWT);
router.post("/", authorizeRoles("manager"), ManagerProfileController.createManagerProfile);
router.get("/", authorizeRoles("admin"), ManagerProfileController.getAllManagerProfiles);
router.get("/user/:userId", authorizeRoles("manager", "admin"), ManagerProfileController.getManagerProfileByUserId);
router.get("/:id", authorizeRoles("manager", "admin"), ManagerProfileController.getManagerProfileById);
router.patch("/:id", authorizeRoles("manager", "admin"), ManagerProfileController.updateManagerProfile);
router.delete("/:id", authorizeRoles("admin"), ManagerProfileController.deleteManagerProfile);

export const ManagerProfileRouters = router;

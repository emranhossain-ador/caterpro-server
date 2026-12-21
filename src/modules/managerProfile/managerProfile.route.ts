import { Router } from "express";
import { ManagerProfileController } from "./managerProfile.controller.js";

const router = Router();

router.post("/", ManagerProfileController.createManagerProfile);
router.get("/", ManagerProfileController.getAllManagerProfiles);
router.get("/user/:userId", ManagerProfileController.getManagerProfileByUserId);
router.get("/:id", ManagerProfileController.getManagerProfileById);
router.patch("/:id", ManagerProfileController.updateManagerProfile);
router.delete("/:id", ManagerProfileController.deleteManagerProfile);

export const ManagerProfileRouters = router;

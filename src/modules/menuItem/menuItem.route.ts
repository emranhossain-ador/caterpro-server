import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { authorizeRoles } from "../../middlewares/authorizeRoles.js";
import { MenuItemController } from "./menuItem.controller.js";

const router = Router();

router.use(authenticateJWT);
router.post("/", authorizeRoles("manager"), MenuItemController.createMenuItem);
router.get("/", authorizeRoles("manager", "admin"), MenuItemController.getAllMenuItems);
router.get("/:id", authorizeRoles("manager", "admin"), MenuItemController.getMenuItemById);
router.patch("/:id", authorizeRoles("manager", "admin"), MenuItemController.updateMenuItem);
router.delete("/:id", authorizeRoles("manager", "admin"), MenuItemController.deleteMenuItem);

export const MenuItemRouters = router;

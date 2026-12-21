import { Router } from "express";
import { MenuItemController } from "./menuItem.controller.js";

const router = Router();

router.post("/", MenuItemController.createMenuItem);
router.get("/", MenuItemController.getAllMenuItems);
router.get("/:id", MenuItemController.getMenuItemById);
router.patch("/:id", MenuItemController.updateMenuItem);
router.delete("/:id", MenuItemController.deleteMenuItem);

export const MenuItemRouters = router;

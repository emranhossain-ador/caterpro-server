import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { authorizeRoles } from "../../middlewares/authorizeRoles.js";
import { CategoryController } from "./category.controller.js";

const router = Router();

router.get("/", CategoryController.getAllCategories);
router.use(authenticateJWT, authorizeRoles("admin"));
router.post("/", CategoryController.createCategory);
router.patch("/:id", CategoryController.updateCategory);
router.delete("/:id", CategoryController.deleteCategory);

export const CategoryRouters = router;

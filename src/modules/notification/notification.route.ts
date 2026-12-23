import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { NotificationController } from "./notification.controller.js";

const router = Router();

router.use(authenticateJWT);
// Every query is scoped to the authenticated user's id; no userId comes from the client.
router.get("/", NotificationController.listNotifications);
router.patch("/read-all", NotificationController.markAllNotificationsRead);
router.patch("/:id/read", NotificationController.markNotificationRead);

export const NotificationRouters = router;

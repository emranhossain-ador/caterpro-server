import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { authorizeRoles } from "../../middlewares/authorizeRoles.js";
import { BookingController } from "./booking.controller.js";

const router = Router();

router.use(authenticateJWT);
router.post("/", authorizeRoles("customer"), BookingController.createBooking);
router.get("/", BookingController.getBookingsForUser);
router.get("/:id", BookingController.getBookingById);
router.delete("/:id", authorizeRoles("customer"), BookingController.deleteBookingForCustomer);
router.post("/:id/report-issue", authorizeRoles("customer", "manager"), BookingController.reportBookingIssue);
router.patch("/:id/issue", authorizeRoles("admin"), BookingController.handleBookingIssue);
router.patch("/:id/admin-review", authorizeRoles("admin"), BookingController.reviewBookingAsAdmin);
router.patch("/:id/status", authorizeRoles("manager"), BookingController.updateBookingStatus);
router.post("/:id/cancel", authorizeRoles("customer"), BookingController.cancelBooking);

export const BookingRouters = router;

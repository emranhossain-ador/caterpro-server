import { Router } from "express";
import authenticateJWT from "../../middlewares/authenticateJWT.js";
import { authorizeRoles } from "../../middlewares/authorizeRoles.js";
import { PaymentController } from "./payment.controller.js";

const router = Router();

// Stripe signs the raw JSON body. This route intentionally does not use customer auth.
router.post("/webhook", PaymentController.handleWebhook);
router.use(authenticateJWT);
router.post("/create-checkout-session", authorizeRoles("customer"), PaymentController.createCheckoutSession);
router.get("/", authorizeRoles("customer", "manager", "admin"), PaymentController.listPayments);
// Booking-centric so the owning customer, assigned manager, or an admin can download it.
router.get("/invoice/:bookingId", authorizeRoles("customer", "manager", "admin"), PaymentController.downloadInvoice);
router.get("/:paymentId", authorizeRoles("customer"), PaymentController.getPayment);

export const PaymentRouters = router;

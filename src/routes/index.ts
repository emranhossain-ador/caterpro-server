import { Router } from 'express';
import { CategoryRouters } from '../modules/category/category.route.js';
import { ManagerProfileRouters } from '../modules/managerProfile/managerProfile.route.js';
import { CateringPackageRouters } from '../modules/cateringPackage/cateringPackage.route.js';
import { MenuItemRouters } from '../modules/menuItem/menuItem.route.js';
import { SavedPackageRouters } from '../modules/savedPackage/savedPackage.route.js';
import { BookingRouters } from '../modules/booking/booking.route.js';
import { PaymentRouters } from '../modules/payment/payment.route.js';
import { AssistantRouters } from '../modules/assistant/assistant.route.js';
import { NotificationRouters } from '../modules/notification/notification.route.js';

const router = Router();
const moduleRoutes = [
    {
        path: '/categories',
        route: CategoryRouters,
    },
    {
        path: '/manager-profiles',
        route: ManagerProfileRouters,
    },
    {
        path: '/catering-packages',
        route: CateringPackageRouters,
    },
    {
        path: '/menu-items',
        route: MenuItemRouters,
    },
    {
        path: '/saved-packages',
        route: SavedPackageRouters,
    },
    {
        path: '/bookings',
        route: BookingRouters,
    },
    {
        path: '/payments',
        route: PaymentRouters,
    },
    {
        path: '/assistant',
        route: AssistantRouters,
    },
    {
        path: '/notifications',
        route: NotificationRouters,
    },
];
moduleRoutes.forEach((route) => {
    router.use(route.path, route.route);
});

export default router;
import { Router } from 'express';
import { CategoryRouters } from '../modules/category/category.route.js';
import { ManagerProfileRouters } from '../modules/managerProfile/managerProfile.route.js';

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
];
moduleRoutes.forEach((route) => {
    router.use(route.path, route.route);
});

export default router;
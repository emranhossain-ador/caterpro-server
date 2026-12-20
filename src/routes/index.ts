import { Router } from 'express';
import { CategoryRouters } from '../modules/category/category.route.js';

const router = Router();
const moduleRoutes = [
    {
        path: '/categories',
        route: CategoryRouters,
    },
];
moduleRoutes.forEach((route) => {
    router.use(route.path, route.route);
});

export default router;
import type { NextFunction, Request, Response } from "express";
import AppError from "../../errors/AppError.js";
import { NotificationService } from "./notification.service.js";

const listNotifications = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const numberParam = (value: unknown, name: string) => {
            if (value === undefined) return undefined;
            if (typeof value !== "string" || !/^\d+$/.test(value)) throw new AppError(400, `${name} must be a positive integer`);
            return Number(value);
        };
        if (req.query.unreadOnly !== undefined && req.query.unreadOnly !== "true" && req.query.unreadOnly !== "false") {
            throw new AppError(400, "unreadOnly must be true or false");
        }
        const result = await NotificationService.listForUser(res.locals.authUserId, {
            page: numberParam(req.query.page, "page"),
            limit: numberParam(req.query.limit, "limit"),
            unreadOnly: req.query.unreadOnly === "true",
        });
        res.status(200).json({ success: true, message: "Notifications fetched successfully", data: result });
    } catch (error) {
        next(error);
    }
};

const markNotificationRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await NotificationService.markRead(id, res.locals.authUserId);
        res.status(200).json({ success: true, message: "Notification marked as read", data: result });
    } catch (error) {
        next(error);
    }
};

const markAllNotificationsRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await NotificationService.markAllRead(res.locals.authUserId);
        res.status(200).json({ success: true, message: "All notifications marked as read", data: result });
    } catch (error) {
        next(error);
    }
};

export const NotificationController = {
    listNotifications,
    markNotificationRead,
    markAllNotificationsRead,
};

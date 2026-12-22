import { NextFunction, Request, Response } from "express";
import { BookingService } from "./booking.service.js";
import type { IAdminBookingFilters } from "./booking.interface.js";

const createBooking = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await BookingService.createBooking(res.locals.authUserId, req.body);
        res.status(201).json({
            success: true,
            message: "Booking request created successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getBookingsForUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const filters: IAdminBookingFilters | undefined = res.locals.authUserRole === "admin"
            ? {
                customerSearch: typeof req.query.customerSearch === "string" ? req.query.customerSearch : undefined,
                managerId: typeof req.query.managerId === "string" ? req.query.managerId : undefined,
                eventDate: typeof req.query.eventDate === "string" ? req.query.eventDate : undefined,
                paymentStatus: typeof req.query.paymentStatus === "string" ? req.query.paymentStatus : undefined,
                bookingStatus: typeof req.query.bookingStatus === "string" ? req.query.bookingStatus : undefined,
                issueStatus: typeof req.query.issueStatus === "string" ? req.query.issueStatus : undefined,
                fraudulent: req.query.fraudulent === "true" ? true : req.query.fraudulent === "false" ? false : undefined,
            }
            : undefined;
        const result = await BookingService.getBookingsForUser(res.locals.authUserId, res.locals.authUserRole, filters);
        res.status(200).json({
            success: true,
            message: "Bookings fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const getBookingById = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await BookingService.getBookingByIdForUser(id, res.locals.authUserId, res.locals.authUserRole);
        res.status(200).json({
            success: true,
            message: "Booking fetched successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const updateBookingStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await BookingService.updateBookingStatus(
            id,
            res.locals.authUserId,
            req.body,
        );
        res.status(200).json({
            success: true,
            message: "Booking status updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const deleteBookingForCustomer = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await BookingService.deleteBookingForCustomer(id, res.locals.authUserId);
        res.status(200).json({
            success: true,
            message: "Booking removed from customer history",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const reportBookingIssue = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await BookingService.reportBookingIssue(id, res.locals.authUserId, res.locals.authUserRole, req.body);
        res.status(200).json({
            success: true,
            message: "Booking issue reported successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const handleBookingIssue = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await BookingService.handleBookingIssue(id, res.locals.authUserId, req.body);
        res.status(200).json({
            success: true,
            message: "Booking issue handled successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const reviewBookingAsAdmin = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const result = await BookingService.reviewBookingAsAdmin(id, res.locals.authUserId, req.body);
        res.status(200).json({
            success: true,
            message: "Booking admin review updated successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

const cancelBooking = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
        const note = typeof req.body?.note === "string" ? req.body.note : undefined;
        const result = await BookingService.cancelBooking(
            id,
            res.locals.authUserId,
            note,
        );
        res.status(200).json({
            success: true,
            message: "Booking cancelled successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const BookingController = {
    createBooking,
    getBookingsForUser,
    getBookingById,
    updateBookingStatus,
    cancelBooking,
    deleteBookingForCustomer,
    reportBookingIssue,
    handleBookingIssue,
    reviewBookingAsAdmin,
};

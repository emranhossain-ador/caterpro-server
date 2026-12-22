import { NextFunction, Request, Response } from "express";
import { BookingService } from "./booking.service.js";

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
        const result = await BookingService.getBookingsForUser(res.locals.authUserId);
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
        const result = await BookingService.getBookingByIdForUser(id, res.locals.authUserId);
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
};

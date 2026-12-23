import type { NextFunction, Request, Response } from "express";
import { AssistantService } from "./assistant.service.js";

const chat = async (req: Request, res: Response, next: NextFunction) => {
    try {
        const result = await AssistantService.chat(req.body, req.ip ?? "unknown");
        res.status(200).json({
            success: true,
            message: "Assistant replied successfully",
            data: result,
        });
    } catch (error) {
        next(error);
    }
};

export const AssistantController = { chat };

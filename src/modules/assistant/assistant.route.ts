import { Router } from "express";
import { AssistantController } from "./assistant.controller.js";

const router = Router();

// Public: the assistant is shown on public pages and only reads published catalog data.
router.post("/chat", AssistantController.chat);

export const AssistantRouters = router;

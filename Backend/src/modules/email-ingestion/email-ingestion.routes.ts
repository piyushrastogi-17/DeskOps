import { Router } from "express";
import { handleInboundEmailWebhook } from "./email-ingestion.controller";

const router = Router();

router.post("/email/inbound", handleInboundEmailWebhook);

export default router;

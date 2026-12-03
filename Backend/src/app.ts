import "./config/env";

import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { ZodError } from "zod";
import { AppError } from "./utils/app-error";
import commentRoutes from "./modules/comments/comment.routes";
import corsMiddleware from "./config/cors";
import authRoutes from "./modules/auth/auth.routes";
import ticketRoutes from "./modules/tickets/ticket.routes";

const app = express();

app.use(helmet());
app.use(corsMiddleware);
app.use(express.json());
app.use(cookieParser());

app.get("/api/v1/health", (_req, res) => {
  res.status(200).json({
    success: true,
    message: "DeskOps backend is running!",
  });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/tickets", ticketRoutes);
app.use("/api/v1/comments", commentRoutes);

app.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: { message: "Route not found." },
  });
});

// Centralized error handler
app.use(
  (
    error: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (error instanceof ZodError) {
      return res.status(400).json({
        success: false,
        error: {
          message: "Validation failed.",
          details: error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
      });
    }
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({
        success: false,
        error: { message: error.message },
      });
    }
    console.error(error);

    return res.status(500).json({
      success: false,
      error: { message: "Internal server error." },
    });
  },
);

export default app;

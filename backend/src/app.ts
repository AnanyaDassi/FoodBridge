import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import "./env.js"; // make sure backend/.env is loaded, even in tests
import { adminRouter } from "./admin/routes.js";
import { applicationsRouter } from "./applications/routes.js";
import { authRouter } from "./auth/routes.js";
import { donationsRouter } from "./donations/routes.js";
import { organizationsRouter } from "./organizations/routes.js";
import { requestsRouter } from "./requests/routes.js";
import { notificationsRouter } from "./notifications/routes.js";
import { searchRouter } from "./search/routes.js";
import { trackingRouter } from "./tracking/routes.js";
import { volunteersRouter } from "./volunteers/routes.js";

export function createApp() {
  const app = express();
  // credentials: true lets the browser send and receive the login cookie.
  app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:5173", credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", service: "foodbridge-api" });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api/applications", applicationsRouter);
  app.use("/api/donations", donationsRouter);
  app.use("/api/organizations", organizationsRouter);
  app.use("/api/requests", requestsRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/search", searchRouter);
  app.use("/api/track", trackingRouter);
  app.use("/api/volunteer", volunteersRouter);

  // Unknown route -> JSON 404
  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Central error handler
  app.use(
    (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
      console.error(err);
      res.status(500).json({ error: "Internal server error" });
    },
  );

  return app;
}

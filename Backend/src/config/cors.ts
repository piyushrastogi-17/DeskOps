import cors from "cors";
import { env } from "./env";

const corsOptions: cors.CorsOptions = {
  origin(origin, callback) {
    // Allow non-browser clients (curl, Supertest, webhooks, server-to-server)
    if (!origin) {
      return callback(null, true);
    }
    if (env.CORS_ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Origin not allowed by CORS policy."));
  },
  credentials: true,
};

export default cors(corsOptions);

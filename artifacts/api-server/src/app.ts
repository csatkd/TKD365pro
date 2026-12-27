import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

const configuredOrigins = new Set(
  [process.env.CORS_ORIGINS, process.env.SITE_URL, process.env.VITE_SITE_URL]
    .flatMap((value) => (value ?? '').split(','))
    .map((origin) => origin.trim())
    .filter(Boolean),
);

const localOrigins = new Set([
  'http://localhost:5000',
  'http://127.0.0.1:5000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(
  cors({
    credentials: true,
    origin(origin, callback) {
      // Non-browser calls (health checks, internal jobs and tests) have no Origin.
      if (!origin || configuredOrigins.has(origin) || (configuredOrigins.size === 0 && localOrigins.has(origin))) {
        callback(null, true);
        return;
      }
      // Reject silently at the CORS boundary: the route is not exposed cross-origin.
      callback(null, false);
    },
  }),
);
app.use((_, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT ?? '1mb' }));
app.use(express.urlencoded({ extended: true, limit: process.env.FORM_BODY_LIMIT ?? '1mb' }));

app.use("/api", router);

export default app;

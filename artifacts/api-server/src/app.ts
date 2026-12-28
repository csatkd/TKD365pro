import express, { type ErrorRequestHandler, type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";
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

type RateLimitRule = {
  name: string;
  methods: ReadonlySet<string>;
  prefixes: readonly string[];
  windowMs: number;
  max: number;
};

const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const rateLimitRules: readonly RateLimitRule[] = [
  {
    name: 'auth',
    methods: mutatingMethods,
    prefixes: ['/api/auth/'],
    windowMs: 15 * 60_000,
    max: 10,
  },
  {
    name: 'verification',
    methods: mutatingMethods,
    prefixes: ['/api/staff/send-verification', '/api/staff/confirm-verification'],
    windowMs: 15 * 60_000,
    max: 5,
  },
  {
    name: 'email',
    methods: mutatingMethods,
    prefixes: ['/api/email/'],
    windowMs: 15 * 60_000,
    max: 20,
  },
  {
    name: 'webhook',
    methods: new Set(['POST']),
    prefixes: ['/api/pss/webhook'],
    windowMs: 60_000,
    max: 120,
  },
  {
    name: 'score-entry',
    methods: mutatingMethods,
    prefixes: ['/api/competition/score-', '/api/bracket/validate-result'],
    windowMs: 60_000,
    max: 300,
  },
  {
    name: 'competition-mutation',
    methods: mutatingMethods,
    prefixes: ['/api/competition/'],
    windowMs: 60_000,
    max: 60,
  },
];

type RateLimitBucket = { startedAt: number; count: number };
const rateLimitBuckets = new Map<string, RateLimitBucket>();
const rateLimitCleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of rateLimitBuckets) {
    const rule = rateLimitRules.find((candidate) => key.startsWith(`${candidate.name}:`));
    if (!rule || now - bucket.startedAt >= rule.windowMs) rateLimitBuckets.delete(key);
  }
}, 5 * 60_000);
rateLimitCleanup.unref();

function resolveRateLimitRule(method: string, path: string): RateLimitRule | undefined {
  return rateLimitRules.find((rule) => rule.methods.has(method) && rule.prefixes.some((prefix) => path.startsWith(prefix)));
}

function rateLimitKey(rule: RateLimitRule, ip: string): string {
  return `${rule.name}:${ip}`;
}

app.use(
  pinoHttp({
    logger,
    genReqId: () => randomUUID(),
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
app.use((req, res, next) => {
  const requestId = (req as typeof req & { id?: string }).id ?? randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-ID', requestId);
  next();
});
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

app.use('/api', (req, res, next) => {
  const rule = resolveRateLimitRule(req.method, req.originalUrl.split('?')[0]);
  if (!rule) {
    next();
    return;
  }

  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
  const key = rateLimitKey(rule, ip);
  const now = Date.now();
  const current = rateLimitBuckets.get(key);
  const bucket = !current || now - current.startedAt >= rule.windowMs
    ? { startedAt: now, count: 0 }
    : current;
  bucket.count += 1;
  rateLimitBuckets.set(key, bucket);

  const remaining = Math.max(0, rule.max - bucket.count);
  const resetAt = Math.ceil((bucket.startedAt + rule.windowMs) / 1000);
  res.setHeader('RateLimit-Limit', String(rule.max));
  res.setHeader('RateLimit-Remaining', String(remaining));
  res.setHeader('RateLimit-Reset', String(resetAt));

  if (bucket.count > rule.max) {
    const retryAfter = Math.max(1, Math.ceil((bucket.startedAt + rule.windowMs - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    const requestId = res.locals.requestId as string;
    res.status(429).json({
      error: {
        code: 'RATE_LIMITED',
        message: 'Trop de requêtes. Veuillez réessayer plus tard.',
        requestId,
      },
    });
    return;
  }

  next();
});

app.use("/api", router);

app.use('/api', (_req, res) => {
  const requestId = res.locals.requestId as string;
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: 'Route API introuvable',
      requestId,
    },
  });
});

const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  const requestId = (res.locals.requestId as string | undefined) ?? randomUUID();
  if (!res.headersSent) res.setHeader('X-Request-ID', requestId);

  const statusCode = typeof error?.statusCode === 'number'
    ? error.statusCode
    : typeof error?.status === 'number'
      ? error.status
      : 500;
  const status = statusCode >= 400 && statusCode < 500 ? statusCode : 500;
  const code = status === 413
    ? 'PAYLOAD_TOO_LARGE'
    : status === 400
      ? 'BAD_REQUEST'
      : status === 401
        ? 'UNAUTHORIZED'
        : status === 403
          ? 'FORBIDDEN'
          : status === 404
            ? 'NOT_FOUND'
            : 'INTERNAL_ERROR';
  const message = status === 413
    ? 'Payload trop volumineux'
    : status === 400
      ? 'Requête invalide'
      : status === 401
        ? 'Authentification requise'
        : status === 403
          ? 'Accès refusé'
          : status === 404
            ? 'Ressource introuvable'
            : 'Une erreur interne est survenue';

  logger.error({ err: error, requestId, status }, 'API request failed');
  if (res.headersSent) return;
  res.status(status).json({ error: { code, message, requestId } });
};

app.use(errorHandler);

export default app;

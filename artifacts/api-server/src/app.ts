import express, { type ErrorRequestHandler, type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { randomUUID } from "node:crypto";
import router from "./routes";
import { logger } from "./lib/logger";
import { BoundedRateLimitStore, evaluateOperationalAlerts, localReadiness, operationalMetrics, opsTokenAllowed, safeApiError, trafficGroup } from "./lib/operations";

import { parseGatewayConfig, PublicVerificationGateway } from "./lib/publicVerificationGateway";

const app: Express = express();
const publicVerificationGateway=new PublicVerificationGateway();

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

const rateLimitBuckets = new BoundedRateLimitStore();
const rateLimitCleanup = setInterval(() => rateLimitBuckets.sweep(Date.now()), 5 * 60_000);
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
          group: trafficGroup(req.url ?? ""),
        };
      },
      // No parser/provider error payload, stack, query, headers or body.
      err() { return { type: "Error" }; },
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
// Metrics do not collect path parameters, IPs, account IDs, cookies or scores.
app.use('/api', (req,res,next) => {
  const group=trafficGroup(req.originalUrl);
  if(group !== 'system'){
    const complete=operationalMetrics.begin(group);
    res.once('finish',()=>complete(res.statusCode));
    res.once('close',()=>complete(res.statusCode,!res.writableFinished));
  }
  next();
});
app.get('/api/readyz', (_req,res) => {
  res.setHeader('Cache-Control','no-store');
  res.status(localReadiness.accepting?200:503).json({status:localReadiness.accepting?'ready':'draining',scope:'local-process'});
});
app.get('/api/ops/metrics', (req,res) => {
  res.setHeader('Cache-Control','private, no-store');
  if(!opsTokenAllowed(process.env.TKD365_OPS_TOKEN,req.headers.authorization,req.socket.remoteAddress)){
    res.status(404).json({error:'Not found'});return;
  }
  const snapshot=operationalMetrics.snapshot();
  res.json({
    scope:'local-process',accepting:localReadiness.accepting,
    uptimeSeconds:Math.floor(process.uptime()),
    rssMiB:Math.ceil(process.memoryUsage().rss/1024/1024),
    rateLimitBuckets:rateLimitBuckets.size,
    ...snapshot,alerts:evaluateOperationalAlerts(snapshot,localReadiness.accepting),
  });
});
app.use('/api',(req,res,next)=>{
  if(localReadiness.accepting || (req.method==='GET'&&(req.path==='/'||req.path==='/healthz'))){next();return;}
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Retry-After','5');
  res.status(503).json({error:{code:'DRAINING',message:'Service temporairement indisponible. Réessayez après vérification.',requestId:res.locals.requestId}});
});
// Anonymous same-origin verification: no browser session, no general JSON parser.
app.all('/api/public/verify-document',(req,res,next)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  if(req.method!=='POST'){res.setHeader('Allow','POST');res.status(405).json({status:'unavailable'});return;}
  if(req.originalUrl.includes('?')||!req.is('application/json')){res.status(400).json({status:'unavailable'});return;}
  next();
});
app.post('/api/public/verify-document',express.json({limit:'1kb',strict:true,inflate:false}),async(req,res)=>{
  const answer=await publicVerificationGateway.verify(parseGatewayConfig(process.env),req.socket.remoteAddress,req.headers['x-tkd365-client-ip'],req.body);
  if(answer.retryAfter)res.setHeader('Retry-After',String(answer.retryAfter));
  res.status(answer.status).json(answer.body);
});
app.use(express.json({ limit: process.env.JSON_BODY_LIMIT ?? '1mb' }));
app.use(express.urlencoded({ extended: true, limit: process.env.FORM_BODY_LIMIT ?? '1mb' }));

app.use('/api', (req, res, next) => {
  const rule = resolveRateLimitRule(req.method, req.originalUrl.split('?')[0].toLowerCase());
  if (!rule) {
    next();
    return;
  }

  const ip = req.ip ?? req.socket.remoteAddress ?? 'unknown';
  const key = rateLimitKey(rule, ip);
  const now = Date.now();
  const admission=rateLimitBuckets.consume(key,now,rule.windowMs,rule.max);
  res.setHeader('RateLimit-Limit', String(rule.max));
  res.setHeader('RateLimit-Remaining', String(admission.remaining));
  res.setHeader('RateLimit-Reset', String(admission.resetAt));
  if (!admission.allowed) {
    res.setHeader('Retry-After', String(admission.retryAfter));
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

  logger.error(safeApiError(status,code,requestId), 'API request failed');
  if (res.headersSent) return;
  res.status(status).json({ error: { code, message, requestId } });
};

app.use(errorHandler);

export default app;

import { Router, type NextFunction, type Request as ExpressRequest, type Response as ExpressResponse } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { legacyRoutes } from './routeTable';
import { enforceRoutePolicy, resolvePolicy } from './routeAuth';
import { NextRequest } from './next-server';
import { requestContext } from './requestContext';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
type Handler = (req: NextRequest) => Promise<Response> | Response;

function parseCookies(header: string | undefined): { name: string; value: string }[] {
  if (!header) return [];
  return header.split(';').flatMap((part) => {
    const idx = part.indexOf('=');
    if (idx < 0) return [];
    const name = part.slice(0, idx).trim();
    let value = part.slice(idx + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {}
    return name ? [{ name, value }] : [];
  });
}

function originOf(req: ExpressRequest): string {
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0] ?? req.protocol;
  const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host ?? 'localhost';
  return `${proto}://${host}`;
}

function toWebRequest(req: ExpressRequest, origin: string): NextRequest {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) value.forEach((v) => headers.append(key, v));
    else if (value !== undefined) headers.set(key, value);
  }
  const hasBody = !['GET', 'HEAD'].includes(req.method);
  let body: string | undefined;
  if (hasBody && req.body !== undefined) {
    body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    headers.delete('content-length');
  }
  return new NextRequest(`${origin}${req.originalUrl}`, { method: req.method, headers, body });
}

async function sendWebResponse(webRes: Response, res: ExpressResponse) {
  res.status(webRes.status);
  webRes.headers.forEach((value, key) => res.setHeader(key, value));
  if (!webRes.body) {
    res.end();
    return;
  }
  const contentType = webRes.headers.get('content-type') ?? '';
  // Preserve backpressure and cancellation for the exact previously inspected
  // document. Other legacy routes retain their original response contract.
  if (webRes.headers.get('x-tkd365-document') === 'inspected') {
    if(res.destroyed){await webRes.body.cancel();return;}
    await pipeline(Readable.fromWeb(webRes.body as any),res);
    return;
  }
  if (contentType.includes('text/event-stream')) {
    Readable.fromWeb(webRes.body as any).pipe(res);
    return;
  }
  res.end(Buffer.from(await webRes.arrayBuffer()));
}

/** Express router that serves the ported Next.js route handlers under /api. */
export function createLegacyRouter(): Router {
  const router = Router();
  for (const { path, mod, policy } of legacyRoutes) {
    for (const method of METHODS) {
      const handler = mod[method] as Handler | undefined;
      if (typeof handler !== 'function') continue;
      const effectivePolicy = resolvePolicy(policy, method);
      router[method.toLowerCase() as 'get'](path, async (req, res, next: NextFunction) => {
        const origin = originOf(req);
        const rawAuth = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
        const bearerMatch = rawAuth.match(/^Bearer\s+(.+)$/i);
        const ctx = {
          cookies: parseCookies(req.headers.cookie),
          sbToken: (req.headers['x-sb-token'] as string | undefined) ?? null,
          bearerToken: bearerMatch ? bearerMatch[1].trim() : null,
          origin,
        };
        try {
          const webRes = await requestContext.run(ctx, async () => {
            const webReq = toWebRequest(req, origin);
            const denied = await enforceRoutePolicy(webReq, effectivePolicy);
            if (denied) return denied;
            return handler(webReq);
          });
          await sendWebResponse(webRes, res);
        } catch (err) {
          next(err);
        }
      });
    }
  }
  return router;
}

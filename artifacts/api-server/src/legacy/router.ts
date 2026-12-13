import { Router, type Request as ExpressRequest, type Response as ExpressResponse } from 'express';
import { Readable } from 'node:stream';
import { legacyRoutes } from './routeTable';
import { NextRequest } from './next-server';
import { requestContext } from './requestContext';
import { logger } from '../lib/logger';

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
  if (contentType.includes('text/event-stream')) {
    Readable.fromWeb(webRes.body as any).pipe(res);
    return;
  }
  res.end(Buffer.from(await webRes.arrayBuffer()));
}

/** Express router that serves the ported Next.js route handlers under /api. */
export function createLegacyRouter(): Router {
  const router = Router();
  for (const [path, mod] of legacyRoutes) {
    for (const method of METHODS) {
      const handler = mod[method] as Handler | undefined;
      if (typeof handler !== 'function') continue;
      router[method.toLowerCase() as 'get'](path, async (req, res) => {
        const origin = originOf(req);
        const ctx = {
          cookies: parseCookies(req.headers.cookie),
          sbToken: (req.headers['x-sb-token'] as string | undefined) ?? null,
          origin,
        };
        try {
          const webRes = await requestContext.run(ctx, () => handler(toWebRequest(req, origin)));
          await sendWebResponse(webRes, res);
        } catch (err) {
          logger.error({ err, path }, 'Legacy API route failed');
          if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
        }
      });
    }
  }
  return router;
}

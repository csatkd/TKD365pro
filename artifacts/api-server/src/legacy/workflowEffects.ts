import { NextRequest, NextResponse } from './next-server';
import { requestContext } from './requestContext';
import { enforceRoutePolicy, resolvePolicy } from './routeAuth';

const EFFECTS = [
  '/competition/auto-seed-brackets',
  '/competition/auto-distribute-tatami',
  '/email/competition-phase-transition',
  '/competition/compute-club-rankings',
  '/competition/compute-federal-rankings',
  '/competition/workflow-step-notify',
] as const;
export type WorkflowEffect = typeof EFFECTS[number];

/**
 * Workflow continuation on the same API instance. Look up the real route and
 * run its POST policy again; never forward identity headers to a URL derived
 * from Host, SITE_URL or a proxy. Preserve request-local auth (cookie,
 * x-sb-token or bearer) and all RLS constraints. Not a public dispatcher.
 */
export async function runWorkflowEffect(parent: NextRequest, effect: WorkflowEffect, body: object): Promise<Response> {
  if (!EFFECTS.includes(effect)) return NextResponse.json({ error:'Effet de workflow inconnu' }, { status:404 });
  const ctx = requestContext.getStore();
  if (!ctx) return NextResponse.json({ error:'Contexte de session requis' }, { status:401 });
  // A lazy import avoids routeTable -> workflow-transition -> routeTable initialization.
  const { legacyRoutes } = await import('./routeTable');
  const route = legacyRoutes.find(r => r.path === effect);
  const post = route?.mod.POST;
  if (!route || typeof post !== 'function') return NextResponse.json({ error:'Effet indisponible' }, { status:503 });
  const headers = new Headers({'content-type':'application/json'});
  for (const key of ['authorization','cookie','x-sb-token']) {
    const value = parent.headers.get(key);
    if (value) headers.set(key,value);
  }
  const request = new NextRequest('http://127.0.0.1/api'+effect,{method:'POST',headers,body:JSON.stringify(body)});
  // Generated links use the configured public URL, or the historical
  // published URL; never a forwarded Host supplied by the caller.
  return requestContext.run({...ctx,origin:'https://tkd-365-pro.replit.app'},async()=>{
    const denied = await enforceRoutePolicy(request,resolvePolicy(route.policy,'POST'));
    if (denied) return denied;
    const response = await (post as (r:NextRequest)=>Promise<Response>|Response)(request);
    return response instanceof Response ? response : NextResponse.json({error:'Réponse interne invalide'},{status:503});
  });
}

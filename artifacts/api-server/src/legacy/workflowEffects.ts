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
export type WorkflowEffectRunner = (parent: NextRequest, effect: WorkflowEffect, body: object) => Promise<Response>;

async function executeWorkflowEffect(parent: NextRequest, effect: WorkflowEffect, body: object): Promise<Response> {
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

/**
 * Narrow injection seam for the G45 vertical rehearsal only.
 *
 * The production runner remains the default. Installing an alternate runner
 * requires an explicit test process, an explicit opt-in flag, and a loopback
 * Supabase/PostgREST URL. No request header or body can activate this seam.
 * Always call the returned restore function in a finally block.
 */
let activeWorkflowEffectRunner: WorkflowEffectRunner = executeWorkflowEffect;

export function setWorkflowEffectRunnerForTests(runner: WorkflowEffectRunner): () => void {
  const supabaseUrl = process.env.SUPABASE_URL;
  let hostname = "";
  try {
    hostname = new URL(supabaseUrl ?? "").hostname.toLowerCase().replace(/^\[|\]$/g, '');
  } catch {
    // Rejected below: an absent or malformed URL is never a test endpoint.
  }
  const isLoopback = hostname === "127.0.0.1" || hostname === "localhost" || hostname === "::1";
  if (process.env.NODE_ENV !== "test" || process.env.TKD365_G45_TEST_MODE !== "1" || !isLoopback) {
    throw new Error("Workflow effect test runner requires NODE_ENV=test, TKD365_G45_TEST_MODE=1 and a loopback SUPABASE_URL");
  }
  if (typeof runner !== "function") throw new TypeError("Workflow effect test runner must be a function");
  const previous = activeWorkflowEffectRunner;
  activeWorkflowEffectRunner = runner;
  return () => {
    activeWorkflowEffectRunner = previous;
  };
}

/** Keep the production call signature stable for the real transition handler. */
export function runWorkflowEffect(parent: NextRequest, effect: WorkflowEffect, body: object): Promise<Response> {
  return activeWorkflowEffectRunner(parent, effect, body);
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const ui = read('artifacts/tkd365pro/src/components/WorkflowStateMachineTab.tsx');
const routes = read('artifacts/api-server/src/legacy/routeTable.ts');
const router = read('artifacts/api-server/src/legacy/router.ts');
const handler = read('artifacts/api-server/src/legacy/routes/competition/workflow-transition/route.ts');
const auth = read('artifacts/api-server/src/legacy/routeAuth.ts');
const effects = read('artifacts/api-server/src/legacy/workflowEffects.ts');

test('G45.13.14 vertical wiring: UI posts to the registered real workflow handler', () => {
  assert.match(ui, /fetch\('\/api\/competition\/workflow-transition'/);
  assert.match(ui, /method:\s*'POST'/);
  assert.match(ui, /competition_id:\s*selectedCompId/);
  assert.match(ui, /target_phase:\s*modal\.to/);
  assert.match(routes, /import \* as r12 from '\.\/routes\/competition\/workflow-transition\/route'/);
  assert.match(routes, /path:\s*'\/competition\/workflow-transition',\s*mod:\s*r12,\s*policy:\s*'staff'/);
  assert.match(router, /const handler = mod\[method\]/);
  assert.match(router, /return handler\(webReq\)/);
});

test('G45.13.14 vertical wiring: the real handler authenticates and checks prerequisites before CAS', () => {
  assert.match(handler, /export async function POST\(req: NextRequest\)/);
  assert.match(handler, /supabase\.auth\.getUser\(\)/);
  assert.match(handler, /ALLOWED_ROLES = \['federation', 'ligue', 'super_admin'\]/);
  assert.match(handler, /checkPrerequisites\(supabase, competition_id, target_phase\)/);
  assert.match(handler, /\.eq\('phase', currentPhase\)/);
  assert.match(handler, /\.from\('competition_workflow_audit_log'\)\.insert\(/);
  assert.match(auth, /return isStaffProfile\(profile\)/);
});

test('G45.13.14 vertical wiring: UI handles conflicts by reloading authoritative state', () => {
  assert.match(ui, /data\.code === 'WORKFLOW_PHASE_CONFLICT' \|\| data\.code === 'LIVE_SCORE_CONFLICT'/);
  assert.match(ui, /await loadWorkflowState\(selectedCompId\)/);
  assert.match(ui, /setToast\(\{ type: 'error'/);
});

test('G45.13.14 vertical wiring: workflow side effects remain real by default and test injection is loopback-gated', () => {
  assert.match(effects, /let activeWorkflowEffectRunner: WorkflowEffectRunner = executeWorkflowEffect/);
  assert.match(effects, /export function setWorkflowEffectRunnerForTests\(runner: WorkflowEffectRunner\)/);
  assert.match(effects, /process\.env\.NODE_ENV\s*!==\s*["']test["']/);
  assert.match(effects, /process\.env\.TKD365_G45_TEST_MODE\s*!==\s*["']1["']/);
  assert.match(effects, /hostname === ["']127\.0\.0\.1["'] \|\| hostname === ["']localhost["'] \|\| hostname === ["']::1["']/);
  assert.match(effects, /return activeWorkflowEffectRunner\(parent, effect, body\)/);
});

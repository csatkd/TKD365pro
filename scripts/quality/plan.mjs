// Deterministic, allow-listed quality checks. No deploy, migration, or live
// database check may be added to this plan. The RLS fixture creates and destroys
// a private local PostgreSQL cluster containing only synthetic data.
const releaseTests = [
  'competition-offline-storage', 'tatami-offline-queue', 'competition-precompetition-anomalies',
  'competition-command-center', 'competition-supervision', 'competition-assistant', 'paid-ai-removal', 'competition-release-integrity', 'competition-optimization', 'competition-operational', 'competition-role-matrix', 'release-artifact-audit', 'release-handoff', 'release-pss-webhook', 'release-pss-manual', 'registration-document-security', 'phase27-private-object-restore', 'phase28-operations', 'phase29-pilot-qualification', 'phase30-training-kit', 'phase31-demo-sandbox', 'phase32-institutional-rehearsal', 'phase33-staging-isolation', 'phase34-controlled-candidate', 'phase35-schema-reconstruction', 'phase36-business-reconstruction', 'phase37-reconciliation', 'phase372-critical', 'phase373-scoring', 'phase374-officials', 'phase375-notifications', 'phase376-automation', 'phase38-tournament', 'phase381-event-draw', 'phase382-badges-journal', 'phase383-sport-decisions', 'phase384-appeals', 'phase385-reconciliation', 'phase386-federal-rankings', 'phase387-ranking-reconciliation', 'phase388-postpublication', 'phase389-versioned-awards', 'phase39-institutional', 'phase391-grade-passport', 'phase392-passport-trust', 'phase393a-g31-public-license', 'phase393a-g32-public-portal', 'phase393a-g33-public-gateway', 'phase393a-g34-trust-chain', 'phase393a-g35-archive-operations', 'phase393a-g36-continuity', 'phase393a-g37-qualification', 'phase393a-g38-industrialization', 'phase393a-g39-reception', 'phase393a-g40-counter-reception', 'phase393a-g41-instruction', 'ui-route-access',
].map(name => './tests/' + name + '.test.mjs');
const testStep = ['node','--import','./tests/register-release-ts-resolver.mjs','--test', ...releaseTests, './tests/quality-pipeline.test.mjs'];

const step = (id, label, command, options = {}) => ({ id, label, command, dependencies: options.dependencies ?? [], cwd: options.cwd ?? '.', fixture: options.fixture ?? false, networkGuard: options.networkGuard ?? false });

export function qualityPlan(mode) {
  if (mode !== 'quick' && mode !== 'full') throw new Error('Invalid mode; choose quick or full.');
  const quick = [step('release-tests','Tests autonomes de régression et du pipeline',testStep,{cwd:'scripts',fixture:true,networkGuard:true})];
  if (mode === 'quick') return quick;
  const full = [
    ...quick,
    step('rls-fixture','Recette RLS sur PostgreSQL local jetable',['node','scripts/security/run-rls-fixture.mjs'],{fixture:true,networkGuard:true}),
    step('schema-fixture','Reconstruction structurelle partielle et catalogue SQL sur PostgreSQL local',['node','scripts/schema/run-schema-rehearsal.mjs'],{dependencies:['rls-fixture'],fixture:true,networkGuard:true}),
    step('install','Installation conforme au fichier verrouillé',['pnpm','install','--frozen-lockfile']),
    step('business-schema-fixture','Recette métier sur schéma reconstruit et écarts de contrat',['node','scripts/schema/run-business-rehearsal.mjs'],{dependencies:['schema-fixture','install'],fixture:true,networkGuard:true}),
    step('audit','Audit des dépendances : niveau élevé ou critique',['pnpm','audit','--audit-level','high'],{dependencies:['install']}),
    step('libs','Compilation TypeScript des bibliothèques',['pnpm','run','typecheck:libs'],{dependencies:['install'],fixture:true}),
    step('web-types','Contrôle TypeScript de l’intégration web',['pnpm','--filter','@workspace/tkd365pro','run','typecheck'],{dependencies:['install','libs'],fixture:true}),
    step('all-types','Contrôle TypeScript intégral (erreurs historiques incluses)',['pnpm','--filter','@workspace/tkd365pro','run','typecheck:all'],{dependencies:['install','libs'],fixture:true}),
    step('api-types','Contrôle TypeScript API',['pnpm','--filter','@workspace/api-server','run','typecheck'],{dependencies:['install','libs'],fixture:true}),
    step('lifecycle','Régression complète du cycle de compétition',['pnpm','--filter','@workspace/scripts','run','test:competition-lifecycle'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('access','Tests simulés des autorisations API',['pnpm','--filter','@workspace/scripts','run','test:api-route-access'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('session-access','Sessions API et identité PSS réelle avec transport simulé',['pnpm','--filter','@workspace/scripts','run','test:api-session-integration'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('document-load','Recette HTTP documentaire multi-comptes et saturation',['pnpm','--filter','@workspace/scripts','run','test:document-operations'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('phase27-competition','Cycle de compétition, effets internes et paliers HTTP 25/50/100',['pnpm','--filter','@workspace/scripts','run','test:phase27-competition'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('pwa-continuity','Continuité hors ligne, brouillons et mise à jour PWA',['pnpm','--filter','@workspace/scripts','run','test:pwa-updates'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('club-isolation','Isolation des données et courriels entre clubs',['pnpm','--filter','@workspace/scripts','run','test:api-club-isolation'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('score-archive','Archivage des conflits de score et validation des données',['pnpm','--filter','@workspace/scripts','run','test:score-conflict-archive'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('routes','Contrôle des routes et de la navigation',['pnpm','--filter','@workspace/scripts','run','test:ui-route-access'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('roles','Tests des permissions fédérales',['pnpm','--filter','@workspace/scripts','run','test:federation-role-permissions'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('onboarding','Tests du démarrage guidé par rôle',['pnpm','--filter','@workspace/scripts','run','test:role-getting-started'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('exports','Tests des garde-fous des exports',['pnpm','--filter','@workspace/scripts','run','test:export-guards'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('web-build','Compilation Vite de la version isolée',['pnpm','--filter','@workspace/tkd365pro','run','build'],{dependencies:['install'],fixture:true}),
    step('api-build','Compilation API (aucun démarrage du serveur)',['pnpm','--filter','@workspace/api-server','run','build'],{dependencies:['install'],fixture:true}),
    step('artifact-integrity','Inventaire SHA-256, configuration fictive et budget initial',['node','scripts/release/audit-build.mjs','fixture'],{dependencies:['web-build','api-build'],fixture:true,networkGuard:true}),
    step('handoff-rehearsal','Préparation vérifiée et démarrage API en boucle locale',['node','scripts/release/run-handoff-rehearsal.mjs'],{dependencies:['artifact-integrity'],fixture:true,networkGuard:true}),
    step('static-rehearsal','Charge synthétique locale et routage de secours',['node','scripts/release/run-static-rehearsal.mjs'],{dependencies:['artifact-integrity'],fixture:true,networkGuard:true}),
    step('chromium','Installation du navigateur de recette',['pnpm','--filter','@workspace/scripts','exec','playwright-core','install','--with-deps','chromium'],{dependencies:['install']}),
    step('browser','Recette navigateur : accès et responsive sur build isolé',['node','--test','./tests/quality-browser.test.mjs'],{dependencies:['web-build','chromium'],cwd:'scripts',fixture:true,networkGuard:true}),
  ];
  const qualified=[...full,step('pilot-fixture','Dossier pilote : preuves synthétiques et décision NO-GO',['node','scripts/release/run-pilot-fixture.mjs'],{dependencies:full.map(s=>s.id),fixture:true,networkGuard:true})];
  const trained=[...qualified,step('training-fixture','Kits pilote cPanel/VPS et registres de formation hors ligne',['node','scripts/release/run-training-fixture.mjs'],{dependencies:qualified.map(s=>s.id),fixture:true,networkGuard:true})];
  const demonstrated=[...trained,step('demo-fixture','Démonstration locale : interfaces réelles, profils fictifs et captures',['node','scripts/release/run-demo-fixture.mjs'],{dependencies:trained.map(s=>s.id),fixture:true,networkGuard:true})];
  const institutional=[...demonstrated,step('institutional-fixture','Kit de recette institutionnelle : preuves locales, registre vide et contrôle NO-GO',['node','scripts/release/run-institutional-fixture.mjs'],{dependencies:demonstrated.map(s=>s.id),fixture:true,networkGuard:true})];
  const staged=[...institutional,step('staging-layout-fixture','Préparation isolée cPanel/VPS : topologie et configurations séparées',['node','scripts/release/run-staging-layout-fixture.mjs'],{dependencies:institutional.map(s=>s.id),fixture:true,networkGuard:true})];
  return [...staged,step('candidate-fixture','Candidat synthétique : build contrôlé, inventaire SQL et intégrité du transfert',['node','scripts/release/run-candidate-fixture.mjs'],{dependencies:staged.map(s=>s.id),fixture:true,networkGuard:true})];
}

export const FIXTURE_ORIGIN = 'https://tkd365-ci.invalid';
export const FIXTURE_KEY = 'ci-fixture-only-not-a-production-key';

// Never propagate the caller's Supabase, DB, AI, or email secrets, including
// variables inherited from the deployment host. The build has a synthetic URL.
const SAFE_ENV = ['PATH','HOME','USER','LOGNAME','SHELL','TMPDIR','TMP','TEMP','SYSTEMROOT','COMSPEC','WINDIR','LANG','LC_ALL',
  'CI','TERM','TZ','PNPM_HOME','XDG_CACHE_HOME','XDG_CONFIG_HOME','PLAYWRIGHT_BROWSERS_PATH','CHROMIUM_PATH','GITHUB_ACTIONS'];
export function qualityEnvironment(parent, fixture, guardPath) {
  const env = Object.fromEntries(SAFE_ENV.flatMap(key => typeof parent[key] === 'string' ? [[key,parent[key]]] : []));
  env.CI = 'true';
  env.TZ = parent.TZ === 'America/New_York' ? 'America/New_York' : 'Africa/Abidjan';
  if (fixture) Object.assign(env,{
    NODE_ENV:'production', PORT:'5199', BASE_PATH:'/',
    VITE_SUPABASE_URL:FIXTURE_ORIGIN, VITE_SUPABASE_ANON_KEY:FIXTURE_KEY,
    SUPABASE_URL:FIXTURE_ORIGIN, SUPABASE_ANON_KEY:FIXTURE_KEY,
    FROM_EMAIL:'quality@example.invalid', ADMIN_EMAIL:'quality@example.invalid',
  });
  if (guardPath) env.NODE_OPTIONS = '--import=' + guardPath;
  return env;
}

export function unmetDependencies(check, results) {
  return check.dependencies.filter(id => results.find(r => r.id === id)?.status !== 'passed');
}

export function qualityVerdict(mode, plan, results) {
  if (results.length !== plan.length || plan.some(check => results.filter(r=>r.id===check.id && r.status==='passed').length !== 1)) return 'failed';
  return mode === 'quick' ? 'targeted-passed' : 'automated-passed';
}

export function reportMarkdown(report) {
  const labels = {passed:'OK',failed:'ÉCHEC',skipped:'NON EXÉCUTÉ'};
  const escape = value => String(value).replace(/[\r\n]/g,' ').replaceAll('|','\\|');
  return [
    '# TKD365 Pro — Rapport de qualité',
    '', 'Révision : `'+escape(report.revision)+'` · Mode : **'+escape(report.mode)+'** · Verdict : **'+escape(report.verdict)+'**',
    '', '| Contrôle | Résultat | Durée (s) | Précision |', '|---|---|---:|---|',
    ...report.results.map(row=>'| '+escape(row.label)+' | '+labels[row.status]+' | '+Math.round(row.durationMs/1000)+' | '+escape(row.detail??'')+' |'),
    '', report.mode==='quick' ? 'Contrôles ciblés seulement ; build, audit et navigateur non exécutés dans ce mode.' : 'Contrôles automatisés uniquement ; aucune autorisation de publication.',
    '', 'Les accès réels à Supabase, les rôles RLS de production et la recette avec opérateurs ne sont pas couverts. Aucun déploiement ni migration.',
  ].join('\n')+'\n';
}

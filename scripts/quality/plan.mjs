// Deterministic, allow-listed quality checks. No deploy, migration, or live
// database check may be added to this plan. The RLS fixture creates and destroys
// a private local PostgreSQL cluster containing only synthetic data.
const releaseTests = [
  'competition-offline-storage', 'tatami-offline-queue', 'competition-precompetition-anomalies',
  'competition-command-center', 'competition-supervision', 'competition-assistant', 'paid-ai-removal', 'competition-release-integrity', 'competition-optimization', 'competition-operational', 'competition-role-matrix', 'release-artifact-audit', 'release-handoff', 'loopback-gateway', 'preproduction-readiness', 'tatami-multi-device', 'release-pss-webhook', 'release-pss-manual', 'schema-source-inventory', 'schema-consumer-inventory', 'schema-service-inventory', 'schema-privilege-audit', 'phase-recipient', 'private-document-reference',
].map(name => './tests/' + name + '.test.mjs');
const testStep = ['node','--import','./tests/register-release-ts-resolver.mjs','--test', ...releaseTests, './tests/quality-pipeline.test.mjs'];

const step = (id, label, command, options = {}) => ({ id, label, command, dependencies: options.dependencies ?? [], cwd: options.cwd ?? '.', fixture: options.fixture ?? false, networkGuard: options.networkGuard ?? false });

export function qualityPlan(mode) {
  if (mode !== 'quick' && mode !== 'full') throw new Error('Invalid mode; choose quick or full.');
  const quick = [step('release-tests','Tests autonomes de régression et du pipeline',testStep,{cwd:'scripts',fixture:true,networkGuard:true})];
  if (mode === 'quick') return quick;
  return [
    ...quick,
    step('rls-fixture','Recette RLS sur PostgreSQL local jetable',['node','scripts/security/run-rls-fixture.mjs'],{fixture:true,networkGuard:true}),
    step('schema-source-inventory','Inventaire verrouillé des sources SQL historiques',['node','scripts/release/run-schema-inventory.mjs'],{fixture:true,networkGuard:true}),
    step('schema-core-fixture','Socle relationnel de compétition sur PostgreSQL local jetable',['node','scripts/security/run-schema-core-fixture.mjs'],{dependencies:['schema-source-inventory'],fixture:true,networkGuard:true}),
    step('schema-consumer-inventory','Cartographie des références SQL littérales de l’application',['node','scripts/release/run-schema-consumer-inventory.mjs'],{dependencies:['schema-source-inventory'],fixture:true,networkGuard:true}),
    step('schema-business-fixture','Recette métier et isolation des accès sur PostgreSQL local jetable',['node','scripts/security/run-schema-business-fixture.mjs'],{dependencies:['schema-core-fixture','schema-consumer-inventory'],fixture:true,networkGuard:true}),
    step('schema-service-inventory','Inventaire lexical des RPC et du stockage',['node','scripts/release/run-schema-service-inventory.mjs'],{dependencies:['schema-consumer-inventory'],fixture:true,networkGuard:true}),
    step('schema-completion-fixture','Recette des contrats métier et publication contrôlée sur PostgreSQL local jetable',['node','scripts/security/run-schema-completion-fixture.mjs'],{dependencies:['schema-business-fixture','schema-service-inventory'],fixture:true,networkGuard:true}),
    step('schema-privilege-audit','Audit lexical des signatures RPC, octrois et usages du stockage',['node','scripts/release/run-schema-privilege-audit.mjs'],{dependencies:['schema-service-inventory'],fixture:true,networkGuard:true}),
    step('schema-document-fixture','Recette documentaire privée sur PostgreSQL local jetable',['node','scripts/security/run-schema-document-fixture.mjs'],{dependencies:['schema-completion-fixture','schema-privilege-audit'],fixture:true,networkGuard:true}),
    step('install','Installation conforme au fichier verrouillé',['pnpm','install','--frozen-lockfile']),
    step('audit','Audit des dépendances : niveau élevé ou critique',['pnpm','audit','--audit-level','high'],{dependencies:['install']}),
    step('libs','Compilation TypeScript des bibliothèques',['pnpm','run','typecheck:libs'],{dependencies:['install'],fixture:true}),
    step('web-types','Contrôle TypeScript de l’intégration web',['pnpm','--filter','@workspace/tkd365pro','run','typecheck'],{dependencies:['install','libs'],fixture:true}),
    step('all-types','Contrôle TypeScript intégral (erreurs historiques incluses)',['pnpm','--filter','@workspace/tkd365pro','run','typecheck:all'],{dependencies:['install','libs'],fixture:true}),
    step('api-types','Contrôle TypeScript API',['pnpm','--filter','@workspace/api-server','run','typecheck'],{dependencies:['install','libs'],fixture:true}),
    step('lifecycle','Régression complète du cycle de compétition',['pnpm','--filter','@workspace/scripts','run','test:competition-lifecycle'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('access','Tests simulés des autorisations API',['pnpm','--filter','@workspace/scripts','run','test:api-route-access'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('session-access','Sessions API et identité PSS réelle avec transport simulé',['pnpm','--filter','@workspace/scripts','run','test:api-session-integration'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('club-isolation','Isolation des données et courriels entre clubs',['pnpm','--filter','@workspace/scripts','run','test:api-club-isolation'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('score-archive','Archivage des conflits de score et validation des données',['pnpm','--filter','@workspace/scripts','run','test:score-conflict-archive'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('routes','Contrôle des routes et de la navigation',['pnpm','--filter','@workspace/scripts','run','test:ui-route-access'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('roles','Tests des permissions fédérales',['pnpm','--filter','@workspace/scripts','run','test:federation-role-permissions'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('onboarding','Tests du démarrage guidé par rôle',['pnpm','--filter','@workspace/scripts','run','test:role-getting-started'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('exports','Tests des garde-fous des exports',['pnpm','--filter','@workspace/scripts','run','test:export-guards'],{dependencies:['install'],fixture:true,networkGuard:true}),
    step('web-build','Compilation Vite de la version isolée',['pnpm','--filter','@workspace/tkd365pro','run','build'],{dependencies:['install'],fixture:true}),
    step('api-build','Compilation API (aucun démarrage du serveur)',['pnpm','--filter','@workspace/api-server','run','build'],{dependencies:['install'],fixture:true}),
    step('artifact-integrity','Inventaire SHA-256, configuration fictive et budget initial',['node','scripts/release/audit-build.mjs','fixture'],{dependencies:['web-build','api-build'],fixture:true,networkGuard:true}),
    step('handoff-rehearsal','Livraison vérifiée, passerelle web/API locale et reprise API',['node','scripts/release/run-handoff-rehearsal.mjs'],{dependencies:['artifact-integrity'],fixture:true,networkGuard:true}),
    step('static-rehearsal','Charge synthétique locale et routage de secours',['node','scripts/release/run-static-rehearsal.mjs'],{dependencies:['artifact-integrity'],fixture:true,networkGuard:true}),
    step('chromium','Installation du navigateur de recette',['pnpm','--filter','@workspace/scripts','exec','playwright-core','install','--with-deps','chromium'],{dependencies:['install']}),
    step('browser','Recette navigateur : accès et responsive sur build isolé',['node','--test','./tests/quality-browser.test.mjs'],{dependencies:['web-build','chromium'],cwd:'scripts',fixture:true,networkGuard:true}),
  ];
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

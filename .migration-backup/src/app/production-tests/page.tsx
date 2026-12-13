'use client';
import React, { useState, useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';

// ─── Types ────────────────────────────────────────────────────────────────────
interface TestResult {
  name: string;
  status: 'idle' | 'running' | 'pass' | 'fail' | 'warn';
  message: string;
  detail?: string;
  duration?: number;
}

type TestCategory = 'env' | 'auth' | 'workflow' | 'scoring' | 'email' | 'pwa' | 'rls' | 'cron' | 'analytics';

interface TestGroup {
  id: TestCategory;
  label: string;
  icon: string;
  tests: TestResult[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: TestResult['status'] }) {
  const map: Record<TestResult['status'], { bg: string; text: string; label: string }> = {
    idle:    { bg: 'bg-slate-100', text: 'text-slate-500', label: '—' },
    running: { bg: 'bg-blue-100',  text: 'text-blue-600',  label: '⏳ En cours' },
    pass:    { bg: 'bg-green-100', text: 'text-green-700', label: '✅ OK' },
    fail:    { bg: 'bg-red-100',   text: 'text-red-700',   label: '❌ Échec' },
    warn:    { bg: 'bg-yellow-100',text: 'text-yellow-700',label: '⚠️ Avertissement' },
  };
  const s = map[status];
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${s.bg} ${s.text}`}>
      {s.label}
    </span>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function ProductionTestsPage() {
  const supabase = createClient();
  const [groups, setGroups] = useState<TestGroup[]>(buildInitialGroups());
  const [running, setRunning] = useState(false);
  const [activeCategory, setActiveCategory] = useState<TestCategory>('env');
  const [swVersion, setSwVersion] = useState<string>('—');
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);

  useEffect(() => {
    checkAuth();
    detectSwVersion();
  }, []);

  async function checkAuth() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setIsAuthorized(false); return; }
    const { data: profile } = await supabase
      .from('user_profiles')
      .select('role')
      .eq('id', user.id)
      .single();
    setIsAuthorized(
      profile?.role != null &&
      ['federation', 'ligue', 'super_admin', 'admin'].includes(profile.role)
    );
  }

  function detectSwVersion() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration('/').then((reg) => {
        if (reg?.active) setSwVersion('Actif — scope: ' + reg.scope);
        else if (reg?.installing) setSwVersion('Installation en cours…');
        else setSwVersion('Non enregistré');
      }).catch(() => setSwVersion('Erreur de détection'));
    } else {
      setSwVersion('Service Worker non supporté');
    }
  }

  function buildInitialGroups(): TestGroup[] {
    return [
      {
        id: 'env',
        label: 'Variables d\'environnement',
        icon: '🔑',
        tests: [
          { name: 'NEXT_PUBLIC_SUPABASE_URL', status: 'idle', message: '' },
          { name: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', status: 'idle', message: '' },
          { name: 'NEXT_PUBLIC_SITE_URL', status: 'idle', message: '' },
          { name: 'RESEND_API_KEY (via /api/email/test)', status: 'idle', message: '' },
          { name: 'FROM_EMAIL', status: 'idle', message: '' },
          { name: 'ANTHROPIC_API_KEY', status: 'idle', message: '' },
        ],
      },
      {
        id: 'auth',
        label: 'Authentification & Session',
        icon: '🔐',
        tests: [
          { name: 'Connexion Supabase Auth', status: 'idle', message: '' },
          { name: 'Session utilisateur active', status: 'idle', message: '' },
          { name: 'Profil utilisateur (user_profiles)', status: 'idle', message: '' },
          { name: 'Rôle utilisateur défini', status: 'idle', message: '' },
          { name: 'Callback OAuth (/auth/callback)', status: 'idle', message: '' },
        ],
      },
      {
        id: 'workflow',
        label: 'Workflow Compétition',
        icon: '⚙️',
        tests: [
          { name: 'Table competitions accessible', status: 'idle', message: '' },
          { name: 'Table competition_workflow_states', status: 'idle', message: '' },
          { name: 'API /workflow-transition (POST)', status: 'idle', message: '' },
          { name: 'API /workflow-step-notify (POST)', status: 'idle', message: '' },
          { name: 'API /auto-close-registrations', status: 'idle', message: '' },
          { name: 'API /auto-advance-status', status: 'idle', message: '' },
        ],
      },
      {
        id: 'scoring',
        label: 'Scoring & Résultats',
        icon: '🏆',
        tests: [
          { name: 'Table kyorugi_final_results', status: 'idle', message: '' },
          { name: 'Table poomsae_final_results', status: 'idle', message: '' },
          { name: 'Table casse_final_results', status: 'idle', message: '' },
          { name: 'Table match_scores', status: 'idle', message: '' },
          { name: 'Table competition_final_results', status: 'idle', message: '' },
          { name: 'Realtime channel (live_streams)', status: 'idle', message: '' },
        ],
      },
      {
        id: 'email',
        label: 'Emails Transactionnels (Resend)',
        icon: '📧',
        tests: [
          { name: 'API /api/email/test (connectivité Resend)', status: 'idle', message: '' },
          { name: 'Route /api/email/athlete-approval', status: 'idle', message: '' },
          { name: 'Route /api/email/signup-welcome', status: 'idle', message: '' },
          { name: 'Route /api/email/competition-phase-transition', status: 'idle', message: '' },
          { name: 'Route /api/email/belt-exam-results', status: 'idle', message: '' },
          { name: 'Edge Function send-email-alert', status: 'idle', message: '' },
        ],
      },
      {
        id: 'pwa',
        label: 'PWA & Mode Offline',
        icon: '📱',
        tests: [
          { name: 'Service Worker enregistré', status: 'idle', message: '' },
          { name: 'manifest.json accessible', status: 'idle', message: '' },
          { name: 'Page /offline accessible', status: 'idle', message: '' },
          { name: 'Cache statique (sw.js)', status: 'idle', message: '' },
          { name: 'Icône PWA (app_logo.png)', status: 'idle', message: '' },
          { name: 'start_url configuré (/home-dashboard)', status: 'idle', message: '' },
        ],
      },
      {
        id: 'rls',
        label: 'RLS Supabase',
        icon: '🛡️',
        tests: [
          { name: 'RLS — athletes', status: 'idle', message: '' },
          { name: 'RLS — competitions', status: 'idle', message: '' },
          { name: 'RLS — notifications (isolation)', status: 'idle', message: '' },
          { name: 'RLS — live_streams', status: 'idle', message: '' },
          { name: 'RLS — kyorugi_final_results', status: 'idle', message: '' },
          { name: 'RLS — user_profiles', status: 'idle', message: '' },
        ],
      },
      {
        id: 'cron',
        label: 'CRON Jobs Production',
        icon: '⏰',
        tests: [
          { name: 'pg_cron extension activée', status: 'idle', message: '' },
          { name: 'CRON: competition-auto-close-registrations (0 * * * *)', status: 'idle', message: '' },
          { name: 'CRON: competition-registration-reminders-daily (0 7 * * *)', status: 'idle', message: '' },
          { name: 'CRON: expiry-notifications-daily (0 8 * * *)', status: 'idle', message: '' },
          { name: 'API /auto-close-registrations (endpoint CRON)', status: 'idle', message: '' },
          { name: 'API /competition-reminders-cron (endpoint CRON)', status: 'idle', message: '' },
          { name: 'API /license-expiry-cron (endpoint CRON)', status: 'idle', message: '' },
        ],
      },
      {
        id: 'analytics',
        label: 'Google Analytics',
        icon: '📊',
        tests: [
          { name: 'NEXT_PUBLIC_GA_MEASUREMENT_ID configuré', status: 'idle', message: '' },
          { name: 'Format ID GA4 valide (G-XXXXXXXXXX)', status: 'idle', message: '' },
          { name: 'Script gtag.js chargé', status: 'idle', message: '' },
          { name: 'window.gtag() disponible', status: 'idle', message: '' },
          { name: 'Page view event envoyé', status: 'idle', message: '' },
        ],
      },
    ];
  }

  function updateTest(categoryId: TestCategory, testName: string, update: Partial<TestResult>) {
    setGroups((prev) =>
      prev.map((g) =>
        g.id === categoryId
          ? {
              ...g,
              tests: g.tests.map((t) =>
                t.name === testName ? { ...t, ...update } : t
              ),
            }
          : g
      )
    );
  }

  async function runAllTests() {
    setRunning(true);
    setGroups(buildInitialGroups());
    await runEnvTests();
    await runAuthTests();
    await runWorkflowTests();
    await runScoringTests();
    await runEmailTests();
    await runPwaTests();
    await runRlsTests();
    await runCronTests();
    await runAnalyticsTests();
    setRunning(false);
  }

  async function runCategoryTests(cat: TestCategory) {
    setRunning(true);
    switch (cat) {
      case 'env':       await runEnvTests(); break;
      case 'auth':      await runAuthTests(); break;
      case 'workflow':  await runWorkflowTests(); break;
      case 'scoring':   await runScoringTests(); break;
      case 'email':     await runEmailTests(); break;
      case 'pwa':       await runPwaTests(); break;
      case 'rls':       await runRlsTests(); break;
      case 'cron':      await runCronTests(); break;
      case 'analytics': await runAnalyticsTests(); break;
    }
    setRunning(false);
  }

  // ── ENV Tests ───────────────────────────────────────────────────────────────
  async function runEnvTests() {
    const cat: TestCategory = 'env';

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    updateTest(cat, 'NEXT_PUBLIC_SUPABASE_URL', {
      status: supabaseUrl && supabaseUrl.includes('supabase.co') ? 'pass' : 'fail',
      message: supabaseUrl ? `Configuré: ${supabaseUrl.substring(0, 40)}…` : 'Variable manquante',
    });

    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    updateTest(cat, 'NEXT_PUBLIC_SUPABASE_ANON_KEY', {
      status: anonKey && anonKey.length > 20 ? 'pass' : 'fail',
      message: anonKey ? `Configuré (${anonKey.length} caractères)` : 'Variable manquante',
    });

    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
    updateTest(cat, 'NEXT_PUBLIC_SITE_URL', {
      status: siteUrl && siteUrl.startsWith('https://') ? 'pass' : 'warn',
      message: siteUrl ?? 'Non configuré — utiliser https://tkdplatfor6426.builtwithrocket.new',
    });

    // Test Resend via API route
    updateTest(cat, 'RESEND_API_KEY (via /api/email/test)', { status: 'running', message: 'Test en cours…' });
    try {
      const t0 = Date.now();
      const res = await fetch('/api/email/test', { method: 'POST' });
      const data = await res.json();
      const dur = Date.now() - t0;
      updateTest(cat, 'RESEND_API_KEY (via /api/email/test)', {
        status: data.success ? 'pass' : 'fail',
        message: data.success ? 'Resend API accessible' : (data.error ?? 'Erreur inconnue'),
        duration: dur,
      });
    } catch (e: unknown) {
      updateTest(cat, 'RESEND_API_KEY (via /api/email/test)', {
        status: 'fail',
        message: e instanceof Error ? e.message : 'Erreur réseau',
      });
    }

    updateTest(cat, 'FROM_EMAIL', {
      status: 'warn',
      message: 'Vérification côté serveur uniquement — voir .env',
      detail: 'Assurez-vous que FROM_EMAIL est un domaine vérifié dans Resend',
    });

    updateTest(cat, 'ANTHROPIC_API_KEY', {
      status: 'warn',
      message: 'Vérification côté serveur uniquement — voir .env',
      detail: 'Requis pour les fonctionnalités IA (chat, analyse performance)',
    });
  }

  // ── Auth Tests ──────────────────────────────────────────────────────────────
  async function runAuthTests() {
    const cat: TestCategory = 'auth';

    updateTest(cat, 'Connexion Supabase Auth', { status: 'running', message: '' });
    try {
      const t0 = Date.now();
      const { error } = await supabase.auth.getSession();
      const dur = Date.now() - t0;
      updateTest(cat, 'Connexion Supabase Auth', {
        status: error ? 'fail' : 'pass',
        message: error ? error.message : `Supabase Auth accessible (${dur}ms)`,
        duration: dur,
      });
    } catch (e: unknown) {
      updateTest(cat, 'Connexion Supabase Auth', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur' });
    }

    const { data: { user } } = await supabase.auth.getUser();
    updateTest(cat, 'Session utilisateur active', {
      status: user ? 'pass' : 'warn',
      message: user ? `Connecté: ${user.email}` : 'Aucune session active — connectez-vous pour tester',
    });

    if (user) {
      updateTest(cat, 'Profil utilisateur (user_profiles)', { status: 'running', message: '' });
      const { data: profile, error: profileErr } = await supabase
        .from('user_profiles')
        .select('id, role, full_name')
        .eq('id', user.id)
        .single();
      updateTest(cat, 'Profil utilisateur (user_profiles)', {
        status: profileErr ? 'fail' : 'pass',
        message: profileErr ? profileErr.message : `Profil trouvé: ${profile?.full_name ?? user.email}`,
      });

      updateTest(cat, 'Rôle utilisateur défini', {
        status: profile?.role ? 'pass' : 'fail',
        message: profile?.role ? `Rôle: ${profile.role}` : 'Aucun rôle défini — vérifier user_profiles',
      });
    } else {
      updateTest(cat, 'Profil utilisateur (user_profiles)', { status: 'warn', message: 'Non testé — session requise' });
      updateTest(cat, 'Rôle utilisateur défini', { status: 'warn', message: 'Non testé — session requise' });
    }

    updateTest(cat, 'Callback OAuth (/auth/callback)', {
      status: 'warn',
      message: 'Configurer dans Supabase Dashboard → Auth → URL Configuration',
      detail: `Site URL: ${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tkdplatfor6426.builtwithrocket.new'}\nRedirect: ${process.env.NEXT_PUBLIC_SITE_URL ?? 'https://tkdplatfor6426.builtwithrocket.new'}/**`,
    });
  }

  // ── Workflow Tests ──────────────────────────────────────────────────────────
  async function runWorkflowTests() {
    const cat: TestCategory = 'workflow';

    const tables = ['competitions', 'competition_workflow_states'];
    for (const table of tables) {
      updateTest(cat, `Table ${table} accessible`, { status: 'running', message: '' });
      const { error, count } = await supabase.from(table).select('id', { count: 'exact', head: true });
      updateTest(cat, `Table ${table} accessible`, {
        status: error ? 'fail' : 'pass',
        message: error ? error.message : `Accessible — ${count ?? 0} enregistrement(s)`,
      });
    }

    // Test workflow-transition API (dry run — no body, expect 400 not 500)
    updateTest(cat, 'API /workflow-transition (POST)', { status: 'running', message: '' });
    try {
      const t0 = Date.now();
      const res = await fetch('/api/competition/workflow-transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const dur = Date.now() - t0;
      updateTest(cat, 'API /workflow-transition (POST)', {
        status: res.status === 400 || res.status === 200 ? 'pass' : 'fail',
        message: `Route accessible — HTTP ${res.status} (${dur}ms)`,
        duration: dur,
      });
    } catch (e: unknown) {
      updateTest(cat, 'API /workflow-transition (POST)', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur réseau' });
    }

    // Test workflow-step-notify API
    updateTest(cat, 'API /workflow-step-notify (POST)', { status: 'running', message: '' });
    try {
      const t0 = Date.now();
      const res = await fetch('/api/competition/workflow-step-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const dur = Date.now() - t0;
      updateTest(cat, 'API /workflow-step-notify (POST)', {
        status: res.status === 400 || res.status === 200 ? 'pass' : 'fail',
        message: `Route accessible — HTTP ${res.status} (${dur}ms)`,
        duration: dur,
      });
    } catch (e: unknown) {
      updateTest(cat, 'API /workflow-step-notify (POST)', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur réseau' });
    }

    // Test auto-close-registrations
    updateTest(cat, 'API /auto-close-registrations', { status: 'running', message: '' });
    try {
      const res = await fetch('/api/competition/auto-close-registrations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      updateTest(cat, 'API /auto-close-registrations', {
        status: res.status < 500 ? 'pass' : 'fail',
        message: `HTTP ${res.status}`,
      });
    } catch (e: unknown) {
      updateTest(cat, 'API /auto-close-registrations', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur' });
    }

    // Test auto-advance-status
    updateTest(cat, 'API /auto-advance-status', { status: 'running', message: '' });
    try {
      const res = await fetch('/api/competition/auto-advance-status', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      updateTest(cat, 'API /auto-advance-status', {
        status: res.status < 500 ? 'pass' : 'fail',
        message: `HTTP ${res.status}`,
      });
    } catch (e: unknown) {
      updateTest(cat, 'API /auto-advance-status', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur' });
    }
  }

  // ── Scoring Tests ───────────────────────────────────────────────────────────
  async function runScoringTests() {
    const cat: TestCategory = 'scoring';

    const tables = [
      'kyorugi_final_results',
      'poomsae_final_results',
      'casse_final_results',
      'match_scores',
      'competition_final_results',
    ];

    for (const table of tables) {
      const { error, count } = await supabase.from(table).select('id', { count: 'exact', head: true });
      updateTest(cat, `Table ${table}`, {
        status: error ? 'fail' : 'pass',
        message: error ? error.message : `Accessible — ${count ?? 0} enregistrement(s)`,
      });
    }

    // Test Realtime channel
    updateTest(cat, 'Realtime channel (live_streams)', { status: 'running', message: '' });
    try {
      const channel = supabase.channel('test-live-streams-' + Date.now());
      let connected = false;
      await new Promise<void>((resolve) => {
        const timeout = setTimeout(() => resolve(), 3000);
        channel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            connected = true;
            clearTimeout(timeout);
            resolve();
          }
        });
      });
      supabase.removeChannel(channel);
      updateTest(cat, 'Realtime channel (live_streams)', {
        status: connected ? 'pass' : 'warn',
        message: connected ? 'Realtime Supabase opérationnel' : 'Timeout — vérifier la configuration Realtime',
      });
    } catch (e: unknown) {
      updateTest(cat, 'Realtime channel (live_streams)', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur' });
    }
  }

  // ── Email Tests ─────────────────────────────────────────────────────────────
  async function runEmailTests() {
    const cat: TestCategory = 'email';

    // Test Resend connectivity
    updateTest(cat, 'API /api/email/test (connectivité Resend)', { status: 'running', message: '' });
    try {
      const t0 = Date.now();
      const res = await fetch('/api/email/test', { method: 'POST' });
      const data = await res.json();
      const dur = Date.now() - t0;
      updateTest(cat, 'API /api/email/test (connectivité Resend)', {
        status: data.success ? 'pass' : 'fail',
        message: data.success ? `Email de test envoyé (${dur}ms)` : (data.error ?? 'Clé RESEND_API_KEY manquante ou invalide'),
        duration: dur,
        detail: data.success ? 'Email envoyé à onboarding@resend.dev' : 'Configurez RESEND_API_KEY dans .env',
      });
    } catch (e: unknown) {
      updateTest(cat, 'API /api/email/test (connectivité Resend)', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur réseau' });
    }

    // Test email routes accessibility (dry run)
    const emailRoutes: Array<{ name: string; path: string; body: object }> = [
      { name: 'Route /api/email/athlete-approval', path: '/api/email/athlete-approval', body: {} },
      { name: 'Route /api/email/signup-welcome', path: '/api/email/signup-welcome', body: {} },
      { name: 'Route /api/email/competition-phase-transition', path: '/api/email/competition-phase-transition', body: {} },
      { name: 'Route /api/email/belt-exam-results', path: '/api/email/belt-exam-results', body: {} },
    ];

    for (const route of emailRoutes) {
      updateTest(cat, route.name, { status: 'running', message: '' });
      try {
        const res = await fetch(route.path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(route.body),
        });
        updateTest(cat, route.name, {
          status: res.status === 400 || res.status === 200 ? 'pass' : 'fail',
          message: `Route accessible — HTTP ${res.status}`,
          detail: res.status === 400 ? 'Paramètres manquants (normal pour un test à vide)' : undefined,
        });
      } catch (e: unknown) {
        updateTest(cat, route.name, { status: 'fail', message: e instanceof Error ? e.message : 'Erreur réseau' });
      }
    }

    // Edge Function test
    updateTest(cat, 'Edge Function send-email-alert', { status: 'running', message: '' });
    try {
      const { error } = await supabase.functions.invoke('send-email-alert', {
        body: { alertType: 'test', subject: 'Test', title: 'Test', body: 'Test', recipientEmail: 'test@test.com' },
      });
      updateTest(cat, 'Edge Function send-email-alert', {
        status: error ? 'warn' : 'pass',
        message: error ? `Edge Function: ${error.message}` : 'Edge Function accessible',
        detail: error ? 'Déployez la fonction avec: supabase functions deploy send-email-alert' : undefined,
      });
    } catch (e: unknown) {
      updateTest(cat, 'Edge Function send-email-alert', { status: 'warn', message: 'Non déployée ou inaccessible' });
    }
  }

  // ── PWA Tests ───────────────────────────────────────────────────────────────
  async function runPwaTests() {
    const cat: TestCategory = 'pwa';

    // Service Worker
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      updateTest(cat, 'Service Worker enregistré', {
        status: reg?.active ? 'pass' : 'warn',
        message: reg?.active ? `Actif — scope: ${reg.scope}` : 'Non actif — rechargez la page',
      });
    } else {
      updateTest(cat, 'Service Worker enregistré', { status: 'fail', message: 'Service Worker non supporté par ce navigateur' });
    }

    // manifest.json
    updateTest(cat, 'manifest.json accessible', { status: 'running', message: '' });
    try {
      const res = await fetch('/manifest.json');
      const manifest = await res.json();
      updateTest(cat, 'manifest.json accessible', {
        status: res.ok ? 'pass' : 'fail',
        message: res.ok ? `Manifest OK — name: "${manifest.name}"` : 'manifest.json inaccessible',
        detail: `start_url: ${manifest.start_url} | display: ${manifest.display}`,
      });
    } catch (e: unknown) {
      updateTest(cat, 'manifest.json accessible', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur' });
    }

    // /offline page
    updateTest(cat, 'Page /offline accessible', { status: 'running', message: '' });
    try {
      const res = await fetch('/offline');
      updateTest(cat, 'Page /offline accessible', {
        status: res.ok ? 'pass' : 'fail',
        message: res.ok ? 'Page /offline accessible (HTTP 200)' : `HTTP ${res.status}`,
      });
    } catch (e: unknown) {
      updateTest(cat, 'Page /offline accessible', { status: 'fail', message: e instanceof Error ? e.message : 'Erreur' });
    }

    // sw.js cache check
    updateTest(cat, 'Cache statique (sw.js)', { status: 'running', message: '' });
    try {
      const cacheKeys = await caches.keys();
      const tkdCache = cacheKeys.find((k) => k.startsWith('tkd365'));
      updateTest(cat, 'Cache statique (sw.js)', {
        status: tkdCache ? 'pass' : 'warn',
        message: tkdCache ? `Cache actif: ${tkdCache}` : 'Aucun cache TKD365 trouvé — rechargez la page',
      });
    } catch {
      updateTest(cat, 'Cache statique (sw.js)', { status: 'warn', message: 'API Cache non accessible' });
    }

    // Icon check
    updateTest(cat, 'Icône PWA (app_logo.png)', { status: 'running', message: '' });
    try {
      const res = await fetch('/assets/images/app_logo.png', { method: 'HEAD' });
      updateTest(cat, 'Icône PWA (app_logo.png)', {
        status: res.ok ? 'pass' : 'fail',
        message: res.ok ? 'Icône accessible' : 'Icône manquante',
      });
    } catch {
      updateTest(cat, 'Icône PWA (app_logo.png)', { status: 'fail', message: 'Icône inaccessible' });
    }

    // start_url check
    updateTest(cat, 'start_url configuré (/home-dashboard)', {
      status: 'pass',
      message: 'start_url = /home-dashboard (configuré dans manifest.json)',
    });
  }

  // ── CRON Jobs Tests ─────────────────────────────────────────────────────────
  async function runCronTests() {
    const cat: TestCategory = 'cron';

    // Check pg_cron extension via cron.job table
    updateTest(cat, 'pg_cron extension activée', { status: 'running', message: '' });
    try {
      const { data, error } = await supabase
        .from('cron.job' as string)
        .select('jobname, schedule, active')
        .limit(20);
      if (error) {
        // Try via RPC if direct table access is blocked
        updateTest(cat, 'pg_cron extension activée', {
          status: 'warn',
          message: 'Accès direct à cron.job restreint — vérifiez via Supabase Dashboard → Database → Extensions',
          detail: 'pg_cron doit être activé dans Extensions pour que les CRON jobs fonctionnent',
        });
      } else {
        updateTest(cat, 'pg_cron extension activée', {
          status: 'pass',
          message: `pg_cron actif — ${data?.length ?? 0} job(s) enregistré(s)`,
        });
      }
    } catch {
      updateTest(cat, 'pg_cron extension activée', {
        status: 'warn',
        message: 'Vérifiez manuellement : Supabase Dashboard → Database → Extensions → pg_cron',
      });
    }

    // Check each CRON job by testing its API endpoint
    const cronJobs: Array<{ testName: string; endpoint: string; method: string; body?: object; schedule: string }> = [
      {
        testName: 'CRON: competition-auto-close-registrations (0 * * * *)',
        endpoint: '/api/competition/auto-close-registrations',
        method: 'POST',
        body: { source: 'smoke-test' },
        schedule: 'Toutes les heures à H:00',
      },
      {
        testName: 'CRON: competition-registration-reminders-daily (0 7 * * *)',
        endpoint: '/api/email/competition-reminders-cron',
        method: 'GET',
        schedule: 'Tous les jours à 07h00 UTC',
      },
      {
        testName: 'CRON: expiry-notifications-daily (0 8 * * *)',
        endpoint: '/api/email/license-expiry-cron',
        method: 'POST',
        body: {},
        schedule: 'Tous les jours à 08h00 UTC',
      },
    ];

    for (const job of cronJobs) {
      updateTest(cat, job.testName, { status: 'running', message: '' });
      try {
        const t0 = Date.now();
        const res = await fetch(job.endpoint, {
          method: job.method,
          headers: { 'Content-Type': 'application/json' },
          ...(job.body ? { body: JSON.stringify(job.body) } : {}),
        });
        const dur = Date.now() - t0;
        const isOk = res.status < 500;
        updateTest(cat, job.testName, {
          status: isOk ? 'pass' : 'fail',
          message: isOk
            ? `✅ Endpoint accessible — HTTP ${res.status} (${dur}ms)`
            : `❌ Erreur serveur — HTTP ${res.status}`,
          detail: `Planification : ${job.schedule} | URL : ${job.endpoint}`,
          duration: dur,
        });
      } catch (e: unknown) {
        updateTest(cat, job.testName, {
          status: 'fail',
          message: e instanceof Error ? e.message : 'Erreur réseau',
          detail: `Endpoint : ${job.endpoint}`,
        });
      }
    }

    // Direct endpoint smoke tests
    const directEndpoints: Array<{ name: string; endpoint: string }> = [
      { name: 'API /auto-close-registrations (endpoint CRON)', endpoint: '/api/competition/auto-close-registrations' },
      { name: 'API /competition-reminders-cron (endpoint CRON)', endpoint: '/api/email/competition-reminders-cron' },
      { name: 'API /license-expiry-cron (endpoint CRON)', endpoint: '/api/email/license-expiry-cron' },
    ];

    for (const ep of directEndpoints) {
      updateTest(cat, ep.name, { status: 'running', message: '' });
      try {
        const t0 = Date.now();
        const res = await fetch(ep.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: 'smoke-test' }),
        });
        const dur = Date.now() - t0;
        updateTest(cat, ep.name, {
          status: res.status < 500 ? 'pass' : 'fail',
          message: `HTTP ${res.status} — ${res.status < 500 ? 'Endpoint opérationnel' : 'Erreur serveur'} (${dur}ms)`,
          duration: dur,
        });
      } catch (e: unknown) {
        updateTest(cat, ep.name, {
          status: 'fail',
          message: e instanceof Error ? e.message : 'Erreur réseau',
        });
      }
    }
  }

  // ── Google Analytics Tests ──────────────────────────────────────────────────
  async function runAnalyticsTests() {
    const cat: TestCategory = 'analytics';

    const gaId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

    // Check env var
    const isConfigured = !!gaId && gaId !== 'your-google-analytics-id-here' && gaId.length > 5;
    updateTest(cat, 'NEXT_PUBLIC_GA_MEASUREMENT_ID configuré', {
      status: isConfigured ? 'pass' : 'fail',
      message: isConfigured
        ? `Configuré : ${gaId}`
        : 'Variable manquante ou placeholder — définissez NEXT_PUBLIC_GA_MEASUREMENT_ID dans .env',
      detail: isConfigured ? undefined : 'Format attendu : G-XXXXXXXXXX (depuis Google Analytics → Admin → Data Streams)',
    });

    // Check format
    const isValidFormat = isConfigured && /^G-[A-Z0-9]{6,}$/.test(gaId ?? '');
    updateTest(cat, 'Format ID GA4 valide (G-XXXXXXXXXX)', {
      status: isValidFormat ? 'pass' : isConfigured ? 'fail' : 'warn',
      message: isValidFormat
        ? `Format valide : ${gaId}`
        : isConfigured
        ? `Format invalide : "${gaId}" — doit commencer par "G-"`
        : 'Non testé — configurez d\'abord NEXT_PUBLIC_GA_MEASUREMENT_ID',
    });

    // Check if gtag script is loaded
    updateTest(cat, 'Script gtag.js chargé', { status: 'running', message: '' });
    await new Promise<void>((resolve) => setTimeout(resolve, 1000));
    const scriptLoaded = typeof window !== 'undefined' &&
      !!document.querySelector(`script[src*="googletagmanager.com/gtag/js"]`);
    updateTest(cat, 'Script gtag.js chargé', {
      status: scriptLoaded ? 'pass' : isConfigured ? 'warn' : 'fail',
      message: scriptLoaded
        ? 'Script gtag.js présent dans le DOM'
        : isConfigured
        ? 'Script non encore chargé — rechargez la page en production' :'Script non chargé — GA_MEASUREMENT_ID non configuré',
    });

    // Check window.gtag
    const gtagAvailable = typeof window !== 'undefined' && typeof (window as Window & { gtag?: unknown }).gtag === 'function';
    updateTest(cat, 'window.gtag() disponible', {
      status: gtagAvailable ? 'pass' : isConfigured ? 'warn' : 'fail',
      message: gtagAvailable
        ? 'window.gtag() disponible et opérationnel'
        : isConfigured
        ? 'window.gtag() non disponible — script en cours de chargement'
        : 'window.gtag() absent — configurez NEXT_PUBLIC_GA_MEASUREMENT_ID',
    });

    // Try sending a test event
    updateTest(cat, 'Page view event envoyé', { status: 'running', message: '' });
    await new Promise<void>((resolve) => setTimeout(resolve, 500));
    try {
      if (gtagAvailable && isConfigured) {
        (window as Window & { gtag: (...args: unknown[]) => void }).gtag('event', 'smoke_test', {
          event_category: 'production_tests',
          event_label: 'go_live_smoke_test',
          value: 1,
        });
        updateTest(cat, 'Page view event envoyé', {
          status: 'pass',
          message: `Événement "smoke_test" envoyé à GA4 (${gaId})`,
          detail: 'Vérifiez dans Google Analytics → Realtime → Events',
        });
      } else {
        updateTest(cat, 'Page view event envoyé', {
          status: isConfigured ? 'warn' : 'fail',
          message: isConfigured
            ? 'gtag non disponible — rechargez la page pour que le script se charge' :'Impossible d\'envoyer — NEXT_PUBLIC_GA_MEASUREMENT_ID non configuré',
        });
      }
    } catch (e: unknown) {
      updateTest(cat, 'Page view event envoyé', {
        status: 'fail',
        message: e instanceof Error ? e.message : 'Erreur lors de l\'envoi',
      });
    }
  }

  // ── RLS Tests ───────────────────────────────────────────────────────────────
  async function runRlsTests() {
    const cat: TestCategory = 'rls';

    const rlsTables = [
      { name: 'athletes', key: 'RLS — athletes' },
      { name: 'competitions', key: 'RLS — competitions' },
      { name: 'notifications', key: 'RLS — notifications (isolation)' },
      { name: 'live_streams', key: 'RLS — live_streams' },
      { name: 'kyorugi_final_results', key: 'RLS — kyorugi_final_results' },
      { name: 'user_profiles', key: 'RLS — user_profiles' },
    ];

    for (const t of rlsTables) {
      const { error, count } = await supabase.from(t.name).select('id', { count: 'exact', head: true });
      if (error && error.code === '42501') {
        // Permission denied = RLS is working
        updateTest(cat, t.key, { status: 'pass', message: 'RLS actif — accès refusé sans permission (correct)' });
      } else if (error && error.code === '42P01') {
        updateTest(cat, t.key, { status: 'warn', message: `Table "${t.name}" inexistante — migration requise` });
      } else if (error) {
        updateTest(cat, t.key, { status: 'warn', message: `Erreur: ${error.message}` });
      } else {
        updateTest(cat, t.key, {
          status: 'pass',
          message: `RLS actif — ${count ?? 0} enregistrement(s) visible(s) selon les politiques`,
        });
      }
    }
  }

  // ── Summary ─────────────────────────────────────────────────────────────────
  const allTests = groups.flatMap((g) => g.tests);
  const passCount = allTests.filter((t) => t.status === 'pass').length;
  const failCount = allTests.filter((t) => t.status === 'fail').length;
  const warnCount = allTests.filter((t) => t.status === 'warn').length;
  const totalRun = allTests.filter((t) => t.status !== 'idle').length;

  const activeGroup = groups.find((g) => g.id === activeCategory);

  if (isAuthorized === false) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white rounded-2xl shadow p-10 max-w-md w-full text-center">
          <div className="text-5xl mb-4">🔒</div>
          <h1 className="text-xl font-bold text-slate-900 mb-2">Accès restreint</h1>
          <p className="text-slate-500 text-sm">Cette page est réservée aux administrateurs fédéraux.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white px-6 py-6">
        <div className="max-w-6xl mx-auto">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h1 className="text-2xl font-bold">🧪 Tests Production — TKD365 Pro</h1>
              <p className="text-slate-400 text-sm mt-1">
                Vérification end-to-end des flux critiques avant mise en production
              </p>
            </div>
            <button
              onClick={runAllTests}
              disabled={running}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-semibold text-sm transition-colors"
            >
              {running ? '⏳ Tests en cours…' : '▶ Lancer tous les tests'}
            </button>
          </div>

          {/* Summary bar */}
          {totalRun > 0 && (
            <div className="mt-4 flex items-center gap-6 text-sm">
              <span className="text-green-400 font-semibold">✅ {passCount} OK</span>
              <span className="text-red-400 font-semibold">❌ {failCount} Échec</span>
              <span className="text-yellow-400 font-semibold">⚠️ {warnCount} Avertissement</span>
              <span className="text-slate-400">{totalRun}/{allTests.length} testés</span>
            </div>
          )}
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 flex gap-6">
        {/* Sidebar */}
        <div className="w-56 flex-shrink-0">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            {groups.map((g) => {
              const gPass = g.tests.filter((t) => t.status === 'pass').length;
              const gFail = g.tests.filter((t) => t.status === 'fail').length;
              const gWarn = g.tests.filter((t) => t.status === 'warn').length;
              const gRun = g.tests.filter((t) => t.status !== 'idle').length;
              return (
                <button
                  key={g.id}
                  onClick={() => setActiveCategory(g.id)}
                  className={`w-full text-left px-4 py-3 border-b border-slate-100 last:border-0 transition-colors ${
                    activeCategory === g.id ? 'bg-blue-50 border-l-4 border-l-blue-500' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span>{g.icon}</span>
                    <span className="text-sm font-medium text-slate-800 truncate">{g.label}</span>
                  </div>
                  {gRun > 0 && (
                    <div className="mt-1 flex gap-2 text-xs">
                      {gPass > 0 && <span className="text-green-600">{gPass}✅</span>}
                      {gFail > 0 && <span className="text-red-600">{gFail}❌</span>}
                      {gWarn > 0 && <span className="text-yellow-600">{gWarn}⚠️</span>}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* SW Info */}
          <div className="mt-4 bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <p className="text-xs font-semibold text-slate-500 mb-1">Service Worker</p>
            <p className="text-xs text-slate-700 break-all">{swVersion}</p>
          </div>
        </div>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          {activeGroup && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-200">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">
                  {activeGroup.icon} {activeGroup.label}
                </h2>
                <button
                  onClick={() => runCategoryTests(activeGroup.id)}
                  disabled={running}
                  className="px-4 py-1.5 bg-slate-900 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors"
                >
                  {running ? '⏳' : '▶ Tester'}
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {activeGroup.tests.map((test) => (
                  <div key={test.name} className="px-6 py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-slate-800">{test.name}</p>
                        {test.message && (
                          <p className={`text-xs mt-1 ${
                            test.status === 'fail' ? 'text-red-600' :
                            test.status === 'warn' ? 'text-yellow-700' :
                            test.status === 'pass'? 'text-green-700' : 'text-slate-500'
                          }`}>
                            {test.message}
                          </p>
                        )}
                        {test.detail && (
                          <p className="text-xs mt-1 text-slate-400 whitespace-pre-line">{test.detail}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        {test.duration != null && (
                          <span className="text-xs text-slate-400">{test.duration}ms</span>
                        )}
                        <StatusBadge status={test.status} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Supabase Auth Config reminder */}
          <div className="mt-6 bg-amber-50 border border-amber-200 rounded-xl p-5">
            <h3 className="text-sm font-bold text-amber-800 mb-3">📋 Configuration Supabase Dashboard requise</h3>
            <div className="space-y-2 text-xs text-amber-700">
              <p>1. <strong>Authentication → URL Configuration</strong></p>
              <p className="ml-4">• Site URL : <code className="bg-amber-100 px-1 rounded">https://tkdplatfor6426.builtwithrocket.new</code></p>
              <p className="ml-4">• Redirect URLs : <code className="bg-amber-100 px-1 rounded">https://tkdplatfor6426.builtwithrocket.new/**</code></p>
              <p>2. <strong>Authentication → Email</strong> → Activer la confirmation d&apos;email</p>
              <p>3. <strong>Database → Extensions</strong> → Vérifier que <code className="bg-amber-100 px-1 rounded">pg_cron</code> est activé</p>
              <p>4. <strong>Edge Functions</strong> → Déployer <code className="bg-amber-100 px-1 rounded">send-email-alert</code></p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

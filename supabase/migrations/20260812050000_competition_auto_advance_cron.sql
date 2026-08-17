-- ─────────────────────────────────────────────────────────────────────────────
-- Cron Job: Competition Auto-Advance Status
-- Runs every 15 minutes to check and advance competition phases
-- Calls /api/competition/auto-advance-status
-- ─────────────────────────────────────────────────────────────────────────────

-- Activer les extensions nécessaires
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Supprimer le job existant s'il existe déjà (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'competition-auto-advance-status') THEN
    PERFORM cron.unschedule('competition-auto-advance-status');
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'cron.unschedule: %', SQLERRM;
END $$;

-- Créer le cron job : toutes les 15 minutes
-- Appelle l'endpoint /api/competition/auto-advance-status
SELECT cron.schedule(
  'competition-auto-advance-status',
  '*/15 * * * *',
  $cron$
  SELECT
    net.http_post(
      url     := 'https://tkdplatfor6426.builtwithrocket.new/api/competition/auto-advance-status',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body    := '{"source": "cron"}'::jsonb
    ) AS request_id;
  $cron$
);

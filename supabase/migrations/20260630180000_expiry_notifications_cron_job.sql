-- ============================================================
-- Cron job : notifications d'expiration licences/assurances
-- Appelle /api/email/license-expiry-cron chaque jour à 08h00 UTC
-- via pg_cron + pg_net (extensions Supabase natives)
-- ============================================================

-- Activer les extensions nécessaires
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Supprimer le job existant s'il existe déjà (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expiry-notifications-daily') THEN
    PERFORM cron.unschedule('expiry-notifications-daily');
  END IF;
END $$;

-- Créer le cron job : tous les jours à 08h00 UTC
-- L'URL et le secret sont passés en dur depuis les variables d'environnement connues.
-- Pour mettre à jour le CRON_SECRET, relancer cette migration ou modifier via le Dashboard Supabase.
SELECT cron.schedule(
  'expiry-notifications-daily',
  '0 8 * * *',
  $cron$
  SELECT
    net.http_post(
      url     := 'https://tkdplatfor6426.builtwithrocket.new/api/email/license-expiry-cron',
      headers := '{"Content-Type": "application/json", "Authorization": "Bearer __CRON_SECRET__"}'::jsonb,
      body    := '{}'::jsonb
    ) AS request_id;
  $cron$
);

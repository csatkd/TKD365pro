-- ============================================================
-- Cron job : rappels d'inscription aux compétitions J-7 et J-3
-- Appelle /api/email/competition-reminders-cron chaque jour à 07h00 UTC
-- via pg_cron + pg_net (extensions Supabase natives)
-- ============================================================

-- Activer les extensions nécessaires
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Supprimer le job existant s'il existe déjà (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'competition-registration-reminders-daily') THEN
    PERFORM cron.unschedule('competition-registration-reminders-daily');
  END IF;
END $$;

-- Créer le cron job : tous les jours à 07h00 UTC
-- Appelle l'endpoint /api/email/competition-reminders-cron qui déclenche
-- automatiquement les rappels J-7 et J-3 pour les compétitions dont la
-- date limite d'inscription approche.
SELECT cron.schedule(
  'competition-registration-reminders-daily',
  '0 7 * * *',
  $cron$
  SELECT
    net.http_get(
      url     := 'https://tkdplatfor6426.builtwithrocket.new/api/email/competition-reminders-cron',
      headers := '{"Content-Type": "application/json", "Authorization": "Bearer __CRON_SECRET__"}'::jsonb
    ) AS request_id;
  $cron$
);

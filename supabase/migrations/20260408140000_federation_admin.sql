-- ─── Federation Admin Dashboard Module ──────────────────────────────────────
-- Timestamp: 20260408140000
-- Provides system_settings table for federation-level configuration

-- ─── System Settings ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.system_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  setting_key TEXT NOT NULL UNIQUE,
  setting_value TEXT,
  setting_type TEXT DEFAULT 'string',
  category TEXT DEFAULT 'general',
  label TEXT,
  description TEXT,
  is_public BOOLEAN DEFAULT false,
  updated_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_system_settings_key ON public.system_settings(setting_key);
CREATE INDEX IF NOT EXISTS idx_system_settings_category ON public.system_settings(category);

-- Updated_at trigger
DROP TRIGGER IF EXISTS on_system_settings_updated ON public.system_settings;
CREATE TRIGGER on_system_settings_updated
  BEFORE UPDATE ON public.system_settings
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- ─── RLS ─────────────────────────────────────────────────────────────────────

ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "federation_admin_all_settings" ON public.system_settings;
CREATE POLICY "federation_admin_all_settings"
  ON public.system_settings
  FOR ALL
  USING (public.is_federation_admin())
  WITH CHECK (public.is_federation_admin());

DROP POLICY IF EXISTS "public_settings_read" ON public.system_settings;
CREATE POLICY "public_settings_read"
  ON public.system_settings
  FOR SELECT
  USING (is_public = true);

-- ─── Seed Default Settings ────────────────────────────────────────────────────

INSERT INTO public.system_settings (setting_key, setting_value, setting_type, category, label, description, is_public)
VALUES
  ('federation_name', 'Fédération Tunisienne de Taekwondo', 'string', 'general', 'Nom de la fédération', 'Nom officiel de la fédération', true),
  ('federation_email', 'contact@ftt.tn', 'string', 'general', 'Email de contact', 'Email officiel de la fédération', true),
  ('federation_phone', '+216 71 000 000', 'string', 'general', 'Téléphone', 'Numéro de téléphone officiel', true),
  ('federation_website', 'https://ftt.tn', 'string', 'general', 'Site web', 'URL du site officiel', true),
  ('season_year', '2025-2026', 'string', 'season', 'Saison en cours', 'Année de la saison sportive active', true),
  ('registration_open', 'true', 'boolean', 'season', 'Inscriptions ouvertes', 'Autoriser les nouvelles inscriptions', false),
  ('max_athletes_per_club', '100', 'number', 'limits', 'Max athlètes par club', 'Nombre maximum d''athlètes par club', false),
  ('license_fee_adult', '50', 'number', 'fees', 'Frais de licence adulte (DT)', 'Montant de la licence pour adultes', false),
  ('license_fee_junior', '30', 'number', 'fees', 'Frais de licence junior (DT)', 'Montant de la licence pour juniors', false),
  ('affiliation_fee', '200', 'number', 'fees', 'Frais d''affiliation club (DT)', 'Frais annuels d''affiliation d''un club', false),
  ('smtp_from_email', 'noreply@ftt.tn', 'string', 'notifications', 'Email expéditeur', 'Adresse email pour les envois automatiques', false),
  ('notifications_enabled', 'true', 'boolean', 'notifications', 'Notifications activées', 'Activer l''envoi de notifications automatiques', false)
ON CONFLICT (setting_key) DO NOTHING;

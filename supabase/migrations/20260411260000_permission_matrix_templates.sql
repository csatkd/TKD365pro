-- ============================================================
-- Migration: Permission Matrix Resource Types + Credential/Badge/Certificate Templates
-- Timestamp: 20260411260000
-- ============================================================

-- 1. Add resource_type column to role_module_permissions for granular resource-level control
ALTER TABLE public.role_module_permissions
ADD COLUMN IF NOT EXISTS resource_type TEXT DEFAULT 'default',
ADD COLUMN IF NOT EXISTS conditions JSONB DEFAULT NULL;

-- Update unique constraint to include resource_type
-- Must drop the constraint (not the index) because the index backs a constraint
ALTER TABLE public.role_module_permissions
DROP CONSTRAINT IF EXISTS role_module_permissions_role_id_module_key_key;

DROP INDEX IF EXISTS idx_rmp_role_module_resource;
CREATE UNIQUE INDEX IF NOT EXISTS idx_rmp_role_module_resource
  ON public.role_module_permissions(role_id, module_key, resource_type);

-- 2. Create credential_templates table for accreditations, badges, and certificates
CREATE TABLE IF NOT EXISTS public.credential_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  template_type TEXT NOT NULL CHECK (template_type IN ('accreditation', 'badge', 'certificate')),
  format TEXT NOT NULL CHECK (format IN ('A6', 'A4')),
  target_roles TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  layout_config JSONB NOT NULL DEFAULT '{}'::JSONB,
  background_color TEXT NOT NULL DEFAULT '#FFFFFF',
  accent_color TEXT NOT NULL DEFAULT '#1e3a5f',
  logo_url TEXT,
  header_text TEXT,
  footer_text TEXT,
  show_photo BOOLEAN NOT NULL DEFAULT true,
  show_qr_code BOOLEAN NOT NULL DEFAULT false,
  show_barcode BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 3. Create generated_credentials table to track issued credentials
CREATE TABLE IF NOT EXISTS public.generated_credentials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id UUID NOT NULL REFERENCES public.credential_templates(id) ON DELETE CASCADE,
  recipient_id UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  recipient_name TEXT NOT NULL,
  recipient_role TEXT NOT NULL,
  recipient_club TEXT,
  event_id UUID REFERENCES public.tkd_events(id) ON DELETE SET NULL,
  competition_id UUID REFERENCES public.competitions(id) ON DELETE SET NULL,
  credential_data JSONB NOT NULL DEFAULT '{}'::JSONB,
  file_url TEXT,
  issued_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMPTZ,
  is_revoked BOOLEAN NOT NULL DEFAULT false,
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.user_profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

-- 4. Indexes
CREATE INDEX IF NOT EXISTS idx_credential_templates_type ON public.credential_templates(template_type);
CREATE INDEX IF NOT EXISTS idx_credential_templates_format ON public.credential_templates(format);
CREATE INDEX IF NOT EXISTS idx_credential_templates_active ON public.credential_templates(is_active);
CREATE INDEX IF NOT EXISTS idx_generated_credentials_template ON public.generated_credentials(template_id);
CREATE INDEX IF NOT EXISTS idx_generated_credentials_recipient ON public.generated_credentials(recipient_id);
CREATE INDEX IF NOT EXISTS idx_generated_credentials_issued ON public.generated_credentials(issued_at DESC);

-- 5. Updated_at trigger for credential_templates
DROP TRIGGER IF EXISTS on_credential_templates_updated ON public.credential_templates;
CREATE TRIGGER on_credential_templates_updated
  BEFORE UPDATE ON public.credential_templates
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 6. Enable RLS
ALTER TABLE public.credential_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_credentials ENABLE ROW LEVEL SECURITY;

-- 7. RLS Policies for credential_templates
DROP POLICY IF EXISTS "all_can_read_credential_templates" ON public.credential_templates;
CREATE POLICY "all_can_read_credential_templates"
ON public.credential_templates
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "super_admin_manage_credential_templates" ON public.credential_templates;
CREATE POLICY "super_admin_manage_credential_templates"
ON public.credential_templates
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- 8. RLS Policies for generated_credentials
DROP POLICY IF EXISTS "all_can_read_generated_credentials" ON public.generated_credentials;
CREATE POLICY "all_can_read_generated_credentials"
ON public.generated_credentials
FOR SELECT
TO authenticated
USING (true);

DROP POLICY IF EXISTS "super_admin_manage_generated_credentials" ON public.generated_credentials;
CREATE POLICY "super_admin_manage_generated_credentials"
ON public.generated_credentials
FOR ALL
TO authenticated
USING (public.is_super_admin())
WITH CHECK (public.is_super_admin());

-- 9. Seed default credential templates
DO $$
DECLARE
  admin_id UUID;
BEGIN
  SELECT id INTO admin_id FROM public.user_profiles LIMIT 1;

  -- Default Accreditation Badge (A6)
  INSERT INTO public.credential_templates (
    name, template_type, format, target_roles, layout_config,
    background_color, accent_color, header_text, footer_text,
    show_photo, show_qr_code, is_active, is_default, created_by
  ) VALUES (
    'Accréditation Standard',
    'accreditation',
    'A6',
    ARRAY['athlete', 'coach', 'arbitre', 'federation', 'benevole', 'vip'],
    jsonb_build_object(
      'fields', jsonb_build_array(
        jsonb_build_object('key', 'full_name', 'label', 'Nom complet', 'position', 'top'),
        jsonb_build_object('key', 'role', 'label', 'Rôle', 'position', 'middle'),
        jsonb_build_object('key', 'club', 'label', 'Club', 'position', 'middle'),
        jsonb_build_object('key', 'category', 'label', 'Catégorie', 'position', 'bottom')
      )
    ),
    '#FFFFFF',
    '#1e3a5f',
    'Fédération Tunisienne de Taekwondo',
    'Accréditation officielle — Non transférable',
    true,
    true,
    true,
    true,
    admin_id
  ) ON CONFLICT DO NOTHING;

  -- Default Badge (A6)
  INSERT INTO public.credential_templates (
    name, template_type, format, target_roles, layout_config,
    background_color, accent_color, header_text, footer_text,
    show_photo, show_qr_code, is_active, is_default, created_by
  ) VALUES (
    'Badge Compétiteur',
    'badge',
    'A6',
    ARRAY['athlete', 'competitor'],
    jsonb_build_object(
      'fields', jsonb_build_array(
        jsonb_build_object('key', 'full_name', 'label', 'Nom', 'position', 'top'),
        jsonb_build_object('key', 'weight_category', 'label', 'Catégorie de poids', 'position', 'middle'),
        jsonb_build_object('key', 'club', 'label', 'Club', 'position', 'middle'),
        jsonb_build_object('key', 'competition', 'label', 'Compétition', 'position', 'bottom')
      )
    ),
    '#f0f4ff',
    '#f97316',
    'Championnat National TKD',
    'Badge officiel de compétition',
    true,
    false,
    true,
    true,
    admin_id
  ) ON CONFLICT DO NOTHING;

  -- Default Certificate (A4)
  INSERT INTO public.credential_templates (
    name, template_type, format, target_roles, layout_config,
    background_color, accent_color, header_text, footer_text,
    show_photo, show_qr_code, is_active, is_default, created_by
  ) VALUES (
    'Certificat de Participation',
    'certificate',
    'A4',
    ARRAY['athlete', 'coach', 'arbitre', 'federation'],
    jsonb_build_object(
      'fields', jsonb_build_array(
        jsonb_build_object('key', 'full_name', 'label', 'Nom complet', 'position', 'center'),
        jsonb_build_object('key', 'event', 'label', 'Événement', 'position', 'center'),
        jsonb_build_object('key', 'date', 'label', 'Date', 'position', 'bottom'),
        jsonb_build_object('key', 'achievement', 'label', 'Réalisation', 'position', 'center')
      )
    ),
    '#FFFFFF',
    '#1e3a5f',
    'Fédération Tunisienne de Taekwondo',
    'Certifié et signé par le Président de la Fédération',
    false,
    true,
    true,
    true,
    admin_id
  ) ON CONFLICT DO NOTHING;

EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'Template seed failed: %', SQLERRM;
END $$;

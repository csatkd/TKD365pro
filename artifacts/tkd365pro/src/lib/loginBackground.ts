import { createClient } from '@/lib/supabase/client';

export const LOGIN_BACKGROUND_BUCKET = 'id-photos';
export const LOGIN_BACKGROUND_SETTING_KEY = 'login_background_path';
const LOGIN_BACKGROUND_PREFIX = 'login-backgrounds/';
const MAX_LOGIN_BACKGROUND_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function toPublicUrl(path: string) {
  const supabase = createClient();
  return supabase.storage.from(LOGIN_BACKGROUND_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function getLoginBackgroundPath(): Promise<string | null> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('system_settings')
    .select('setting_value')
    .eq('setting_key', LOGIN_BACKGROUND_SETTING_KEY)
    .eq('is_public', true)
    .maybeSingle();

  if (error) throw error;
  return data?.setting_value || null;
}

export async function getLoginBackgroundUrl(): Promise<string | null> {
  const path = await getLoginBackgroundPath();
  return path ? toPublicUrl(path) : null;
}

export async function saveLoginBackground(file: File): Promise<{ path: string; url: string }> {
  const extension = ALLOWED_IMAGE_TYPES[file.type];
  if (!extension) throw new Error('Choisissez une image JPG, PNG ou WebP.');
  if (file.size > MAX_LOGIN_BACKGROUND_SIZE) throw new Error('L’image ne doit pas dépasser 5 Mo.');

  const supabase = createClient();
  const oldPath = await getLoginBackgroundPath();
  const path = `${LOGIN_BACKGROUND_PREFIX}${crypto.randomUUID()}.${extension}`;
  const { error: uploadError } = await supabase.storage
    .from(LOGIN_BACKGROUND_BUCKET)
    .upload(path, file, {
      cacheControl: '3600',
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) throw uploadError;

  try {
    const { data: userData } = await supabase.auth.getUser();
    const { error: settingsError } = await supabase
      .from('system_settings')
      .upsert({
        setting_key: LOGIN_BACKGROUND_SETTING_KEY,
        setting_value: path,
        setting_type: 'string',
        category: 'branding',
        label: 'Image de fond de la connexion',
        is_public: true,
        updated_by: userData.user?.id ?? null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'setting_key' });

    if (settingsError) throw settingsError;
  } catch (error) {
    await supabase.storage.from(LOGIN_BACKGROUND_BUCKET).remove([path]);
    throw error;
  }

  if (oldPath?.startsWith(LOGIN_BACKGROUND_PREFIX)) {
    await supabase.storage.from(LOGIN_BACKGROUND_BUCKET).remove([oldPath]);
  }

  return { path, url: toPublicUrl(path) };
}

export async function removeLoginBackground(): Promise<void> {
  const supabase = createClient();
  const oldPath = await getLoginBackgroundPath();
  const { data: userData } = await supabase.auth.getUser();
  const { error } = await supabase
    .from('system_settings')
    .upsert({
      setting_key: LOGIN_BACKGROUND_SETTING_KEY,
      setting_value: '',
      setting_type: 'string',
      category: 'branding',
      label: 'Image de fond de la connexion',
      is_public: true,
      updated_by: userData.user?.id ?? null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'setting_key' });

  if (error) throw error;
  if (oldPath?.startsWith(LOGIN_BACKGROUND_PREFIX)) {
    await supabase.storage.from(LOGIN_BACKGROUND_BUCKET).remove([oldPath]);
  }
}

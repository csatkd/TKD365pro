import { useId, useState } from 'react';
import { Link2, LoaderCircle, Upload } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import EntityVisual from '@/components/EntityVisual';

export type OrganizationType = 'club' | 'ligue';

interface OrganizationLogoFieldProps {
  entityType: OrganizationType;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  error?: string;
  disabled?: boolean;
}

const MAX_LOGO_SIZE = 5 * 1024 * 1024;
const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function isValidOrganizationLogoUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

export default function OrganizationLogoField({
  entityType,
  value,
  onChange,
  required = false,
  error,
  disabled = false,
}: OrganizationLogoFieldProps) {
  const inputId = useId();
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const entityLabel = entityType === 'club' ? 'du club' : 'de la ligue';

  async function uploadLogo(file?: File) {
    if (!file) return;
    setUploadError('');

    const extension = IMAGE_EXTENSIONS[file.type];
    if (!extension) {
      setUploadError('Formats acceptés : JPG, PNG ou WebP.');
      return;
    }
    if (file.size > MAX_LOGO_SIZE) {
      setUploadError('Le logo ne doit pas dépasser 5 Mo.');
      return;
    }

    setUploading(true);
    try {
      const supabase = createClient();
      const path = `${entityType}-logos/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from('id-photos')
        .upload(path, file, {
          upsert: false,
          cacheControl: '3600',
          contentType: file.type,
        });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from('id-photos').getPublicUrl(path);
      if (!data.publicUrl) throw new Error('Le lien public du logo est indisponible.');
      onChange(data.publicUrl);
    } catch (cause) {
      setUploadError(cause instanceof Error ? cause.message : 'Le téléversement du logo a échoué.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor={`${inputId}-url`} className="block text-xs font-600 text-navy-700">
        Logo {entityLabel} {required && <span className="text-red-500">*</span>}
      </label>
      <div className="rounded-xl border border-navy-200 p-3 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-navy-100 bg-navy-50 flex items-center justify-center">
            <EntityVisual
              kind={entityType === 'club' ? 'club' : 'league'}
              name={entityType === 'club' ? 'Club' : 'Ligue'}
              imageUrl={isValidOrganizationLogoUrl(value) ? value : null}
              className="h-full w-full"
            />
          </div>
          <div className="min-w-0 flex-1">
            <label
              htmlFor={`${inputId}-file`}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-navy-200 px-3 py-2 text-sm font-600 text-navy-700 hover:bg-navy-50 ${disabled || uploading ? 'pointer-events-none opacity-60' : ''}`}
            >
              {uploading ? <LoaderCircle size={15} className="animate-spin" /> : <Upload size={15} />}
              {uploading ? 'Téléversement…' : 'Importer une image'}
            </label>
            <input
              id={`${inputId}-file`}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={disabled || uploading}
              onChange={(event) => {
                void uploadLogo(event.currentTarget.files?.[0]);
                event.currentTarget.value = '';
              }}
            />
            <p className="mt-1 text-xs text-navy-400">JPG, PNG ou WebP · 5 Mo maximum</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-navy-400">
          <span className="h-px flex-1 bg-navy-100" />
          <span>ou coller un lien</span>
          <span className="h-px flex-1 bg-navy-100" />
        </div>
        <div className="relative">
          <Link2 size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-400" aria-hidden="true" />
          <input
            id={`${inputId}-url`}
            type="url"
            value={value}
            onChange={(event) => {
              setUploadError('');
              onChange(event.target.value);
            }}
            disabled={disabled || uploading}
            placeholder="https://exemple.ci/logo.png"
            className="w-full rounded-lg border border-navy-200 py-2 pl-9 pr-3 text-sm text-navy-800 focus:border-primary-400 focus:outline-none focus:ring-2 focus:ring-primary-100 disabled:bg-navy-50"
          />
        </div>
      </div>
      {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
      {uploadError && <p className="text-xs text-red-600" role="alert">{uploadError}</p>}
    </div>
  );
}

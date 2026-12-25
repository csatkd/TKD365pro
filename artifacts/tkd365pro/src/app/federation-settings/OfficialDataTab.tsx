'use client';
import React, { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Plus, Save, Trash2, Upload } from 'lucide-react';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/contexts/AuthContext';
import { createClient } from '@/lib/supabase/client';
import { formatDateCI } from '@/lib/countryProfile';
import { parseCommunes, parseFees, type CommuneRow, type FeeRow } from '@/lib/federationOfficialData';

type Section = 'license_fees' | 'grade_fees' | 'regulations' | 'logo' | 'commune_regions';
type FileEntry = { title: string; path: string; fileName: string };
type Stored = { section: Section; data: any[]; source_reference: string; validated_on: string; updated_at: string };

const BUCKET = 'federation-official';
const MAX_FILE_SIZE = 20 * 1024 * 1024;
const EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
};
const inputClass = 'rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50';
const secondaryButton = 'flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50';

const SECTIONS: { id: Section; title: string; hint: string }[] = [
  { id: 'license_fees', title: 'Tarifs de licence', hint: 'Montants en FCFA, par catégorie de licence.' },
  { id: 'grade_fees', title: 'Frais de passage de grades', hint: 'Montants en FCFA, par grade.' },
  { id: 'regulations', title: 'Règlements nationaux', hint: 'PDF, 20 Mo maximum.' },
  { id: 'logo', title: 'Logo officiel', hint: 'PNG, JPG ou WebP, 20 Mo maximum.' },
  { id: 'commune_regions', title: 'Correspondance commune-région', hint: 'Une ligne par commune : commune;région. Vous pouvez coller deux colonnes d’un tableur.' },
];

async function openFile(path: string, onError: (message: string) => void) {
  const { data, error } = await createClient().storage.from(BUCKET).createSignedUrl(path, 300);
  if (error || !data) onError('Impossible d’ouvrir le fichier.');
  else window.location.assign(data.signedUrl);
}

function SectionCard({ section, title, hint, stored, canManage, onSaved }: {
  section: Section; title: string; hint: string; stored?: Stored; canManage: boolean; onSaved: (row: Stored) => void;
}) {
  const { addToast } = useToast();
  const isFees = section === 'license_fees' || section === 'grade_fees';
  const isFiles = section === 'regulations' || section === 'logo';
  const [fees, setFees] = useState(() => isFees
    ? ((stored?.data ?? []) as FeeRow[]).map((row) => ({ label: row.label, amount: String(row.amount) }))
    : []);
  const [communes, setCommunes] = useState(() => section === 'commune_regions'
    ? ((stored?.data ?? []) as CommuneRow[]).map((row) => `${row.commune};${row.region}`).join('\n')
    : '');
  const [files, setFiles] = useState<FileEntry[]>(() => (isFiles ? stored?.data ?? [] : []));
  const [source, setSource] = useState(stored?.source_reference ?? '');
  const [validatedOn, setValidatedOn] = useState(stored?.validated_on ?? '');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const upload = async (file?: File) => {
    if (!file) return;
    const extension = EXTENSIONS[file.type];
    const accepted = section === 'logo' ? extension && extension !== 'pdf' : extension === 'pdf';
    if (!accepted || file.size > MAX_FILE_SIZE) {
      setErrors([`Fichier refusé. ${hint}`]);
      return;
    }
    setBusy(true);
    setErrors([]);
    const path = `${section}/${crypto.randomUUID()}.${extension}`;
    const { error } = await createClient().storage.from(BUCKET).upload(path, file, { contentType: file.type });
    setBusy(false);
    if (error) {
      setErrors([`Le téléversement a échoué : ${error.message}`]);
      return;
    }
    const entry = { title: file.name.replace(/\.[^.]+$/, ''), path, fileName: file.name };
    setFiles((current) => (section === 'logo' ? [entry] : [...current, entry]));
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    let data: unknown[] = files;
    let problems: string[] = files.some((file) => !file.title.trim()) ? ['Chaque fichier doit avoir un titre.'] : [];
    if (isFees) ({ rows: data, errors: problems } = parseFees(fees));
    if (section === 'commune_regions') ({ rows: data, errors: problems } = parseCommunes(communes));
    if (!stored && data.length === 0 && problems.length === 0) problems = ['Saisissez au moins un élément avant d’enregistrer.'];
    if (!source.trim() || !validatedOn) problems = [...problems, 'Indiquez le document validé et sa date de validation.'];
    setErrors(problems);
    if (problems.length) return;

    setBusy(true);
    const table = createClient().from('federation_official_data');
    const values = { data, source_reference: source.trim(), validated_on: validatedOn };
    // La condition sur updated_at évite d’écraser la saisie d’un autre gestionnaire.
    const result = stored
      ? await table.update(values).eq('section', section).eq('updated_at', stored.updated_at).select('*').maybeSingle()
      : await table.insert({ section, ...values }).select('*').maybeSingle();
    setBusy(false);
    if (result.error?.code === '23505' || (!result.error && !result.data)) {
      setErrors(['Cette rubrique a été modifiée entre-temps. Rechargez la page avant d’enregistrer.']);
    } else if (result.error) {
      setErrors([`L’enregistrement a échoué : ${result.error.message}`]);
    } else {
      onSaved(result.data as Stored);
      addToast(`${title} : enregistrement effectué.`, 'success');
    }
  };

  return (
    <form onSubmit={save} noValidate className="rounded-xl border border-slate-200 bg-white p-5">
      <h3 className="font-semibold text-slate-800">{title}</h3>
      <p className="mt-0.5 text-xs text-slate-500">{hint}</p>
      <p className="mt-2 text-xs font-medium text-slate-600">
        {stored && stored.data.length > 0
          ? `Validé le ${formatDateCI(stored.validated_on)} · ${stored.source_reference}`
          : 'Aucune donnée officielle enregistrée.'}
      </p>

      <fieldset disabled={!canManage || busy} className="mt-4 space-y-3">
        {isFees && (
          <>
            {fees.map((row, index) => (
              <div key={index} className="flex gap-2">
                <input aria-label={`Intitulé, ligne ${index + 1}`} placeholder={section === 'grade_fees' ? 'Grade' : 'Catégorie'} value={row.label}
                  onChange={(e) => setFees((current) => current.map((item, i) => (i === index ? { ...item, label: e.target.value } : item)))}
                  className={`${inputClass} min-w-0 flex-1`} />
                <input aria-label={`Montant en FCFA, ligne ${index + 1}`} placeholder="FCFA" inputMode="numeric" value={row.amount}
                  onChange={(e) => setFees((current) => current.map((item, i) => (i === index ? { ...item, amount: e.target.value } : item)))}
                  className={`${inputClass} w-32`} />
                {canManage && (
                  <button type="button" aria-label={`Retirer la ligne ${index + 1}`} onClick={() => setFees((current) => current.filter((_, i) => i !== index))}
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                )}
              </div>
            ))}
            {canManage && (
              <button type="button" onClick={() => setFees((current) => [...current, { label: '', amount: '' }])} className={secondaryButton}>
                <Plus className="h-4 w-4" /> Ajouter une ligne
              </button>
            )}
          </>
        )}

        {section === 'commune_regions' && (
          <textarea aria-label="Communes et régions" rows={8} value={communes} onChange={(e) => setCommunes(e.target.value)} className={`${inputClass} w-full font-mono`} />
        )}

        {isFiles && (
          <>
            {files.map((file, index) => (
              <div key={file.path} className="flex items-center gap-2">
                <input aria-label={`Titre du fichier ${index + 1}`} value={file.title}
                  onChange={(e) => setFiles((current) => current.map((item, i) => (i === index ? { ...item, title: e.target.value } : item)))}
                  className={`${inputClass} min-w-0 flex-1`} />
                {canManage && (
                  <button type="button" aria-label={`Retirer ${file.fileName}`} onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                )}
              </div>
            ))}
            {canManage && (
              <label className={`${secondaryButton} w-fit cursor-pointer focus-within:ring-2 focus-within:ring-blue-500`}>
                <Upload className="h-4 w-4" /> {section === 'logo' ? 'Choisir le logo' : 'Ajouter un règlement'}
                <input type="file" className="sr-only" accept={section === 'logo' ? 'image/png,image/jpeg,image/webp' : 'application/pdf'}
                  onChange={(e) => { void upload(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
              </label>
            )}
          </>
        )}

        {canManage && (
          <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-end">
            <label className="flex-1 text-xs text-slate-600">Document validé (référence)
              <input value={source} maxLength={300} onChange={(e) => setSource(e.target.value)} className={`${inputClass} mt-1 w-full`} />
            </label>
            <label className="text-xs text-slate-600">Date de validation
              <input type="date" value={validatedOn} onChange={(e) => setValidatedOn(e.target.value)} className={`${inputClass} mt-1 block w-full`} />
            </label>
            <button type="submit" className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60">
              <Save className="h-4 w-4" /> Enregistrer
            </button>
          </div>
        )}
      </fieldset>

      {isFiles && files.length > 0 && (
        <ul className="mt-3 space-y-1">
          {files.map((file) => (
            <li key={file.path}>
              <button type="button" onClick={() => void openFile(file.path, (message) => setErrors([message]))}
                className="flex items-center gap-1 text-sm text-blue-700 underline">
                Ouvrir {file.title || file.fileName} <ExternalLink className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {errors.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-sm text-red-700">
          {errors.slice(0, 8).map((message) => <li key={message}>{message}</li>)}
          {errors.length > 8 && <li>… et {errors.length - 8} autres erreurs.</li>}
        </ul>
      )}
    </form>
  );
}

export default function OfficialDataTab() {
  const { role, isSuperAdmin } = useAuth();
  const canManage = isSuperAdmin || role === 'federation';
  const [rows, setRows] = useState<Stored[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    const { data, error } = await createClient().from('federation_official_data').select('*');
    if (error) {
      setLoadError(error.code === 'PGRST205' || error.code === '42P01'
        ? 'La base de données n’est pas encore prête pour ces informations. Un administrateur doit appliquer la mise à jour des données officielles.'
        : `Impossible de charger les données officielles : ${error.message}`);
      return;
    }
    setRows((data ?? []) as Stored[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (loadError) {
    return (
      <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        {loadError}
        <button onClick={() => void load()} className="ml-2 font-semibold underline">Réessayer</button>
      </div>
    );
  }
  if (!rows) return <p className="py-8 text-center text-sm text-slate-500">Chargement des données officielles…</p>;

  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-800">
        Saisissez uniquement des informations issues de documents validés par la FITKD.
        {!canManage && ' Consultation seule : la modification est réservée à la Fédération.'}
      </p>
      {SECTIONS.map((section) => (
        <SectionCard
          key={section.id}
          section={section.id}
          title={section.title}
          hint={section.hint}
          canManage={canManage}
          stored={rows.find((row) => row.section === section.id)}
          onSaved={(saved) => setRows((current) => [...(current ?? []).filter((row) => row.section !== saved.section), saved])}
        />
      ))}
    </div>
  );
}

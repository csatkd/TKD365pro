export interface CompetitionTemplate {
  id: string;
  name: string;
  description: string | null;
  comp_type: string;
  level: string | null;
  location: string | null;
  city: string | null;
  venue: string | null;
  organizer: string | null;
  capacity: number | null;
  tatami_count: number | null;
  require_medical_cert: boolean;
  require_licence: boolean;
  registration_duration_days: number | null;
  is_active: boolean;
  created_at: string;
}

export type CompetitionTemplateForm = Omit<CompetitionTemplate, 'id' | 'created_at'>;

type SupabaseResult<T> = {
  data: T | null;
  error: { message: string } | null;
};

type SupabaseLike = {
  from: (table: string) => any;
};

export async function loadCompetitionTemplates(
  supabase: SupabaseLike
): Promise<SupabaseResult<CompetitionTemplate[]>> {
  const { data, error } = await supabase
    .from('competition_templates')
    .select('*')
    .order('created_at', { ascending: false });

  return { data: (data ?? []) as CompetitionTemplate[], error };
}

export async function saveCompetitionTemplate(
  supabase: SupabaseLike,
  templateId: string | null,
  payload: CompetitionTemplateForm
): Promise<SupabaseResult<CompetitionTemplate>> {
  const result = templateId
    ? await supabase.from('competition_templates').update(payload).eq('id', templateId).select('*').single()
    : await supabase.from('competition_templates').insert(payload).select('*').single();

  return result as SupabaseResult<CompetitionTemplate>;
}

export async function duplicateCompetitionTemplate(
  supabase: SupabaseLike,
  template: CompetitionTemplate
): Promise<SupabaseResult<CompetitionTemplate>> {
  const { id: _id, created_at: _createdAt, ...values } = template;
  const result = await supabase
    .from('competition_templates')
    .insert({ ...values, name: `${template.name} (copie)` })
    .select('*')
    .single();

  return result as SupabaseResult<CompetitionTemplate>;
}

export async function deleteCompetitionTemplate(
  supabase: SupabaseLike,
  templateId: string
): Promise<{ error: { message: string } | null }> {
  return await supabase.from('competition_templates').delete().eq('id', templateId);
}

interface RunMutationOptions {
  supabase: SupabaseLike;
  mutate: () => Promise<{ error: { message: string } | null }>;
  successMessage: string;
  errorPrefix: string;
  onTemplatesLoaded: (templates: CompetitionTemplate[], loadError: string | null) => void;
  notify: (message: string, type: 'success' | 'error') => void;
}

/**
 * Re-read durable state after every attempted write so failed or partially
 * committed requests cannot leave the visible list out of sync with the table.
 */
export async function runCompetitionTemplateMutation({
  supabase,
  mutate,
  successMessage,
  errorPrefix,
  onTemplatesLoaded,
  notify,
}: RunMutationOptions): Promise<boolean> {
  let mutationError: string | null = null;
  try {
    const result = await mutate();
    mutationError = result.error?.message ?? null;
  } catch (error) {
    mutationError = error instanceof Error ? error.message : String(error);
  }

  let loadError: string | null = null;
  try {
    const refreshed = await loadCompetitionTemplates(supabase);
    loadError = refreshed.error?.message ?? null;
    onTemplatesLoaded(loadError ? [] : refreshed.data ?? [], loadError);
  } catch (error) {
    loadError = error instanceof Error ? error.message : String(error);
    onTemplatesLoaded([], loadError);
  }

  if (mutationError || loadError) {
    notify(`${errorPrefix} ${mutationError ?? loadError}`, 'error');
    return false;
  }

  notify(successMessage, 'success');
  return true;
}

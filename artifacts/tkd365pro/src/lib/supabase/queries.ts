/**
 * Module centralisé de requêtes Supabase pour TKD365 Pro.
 *
 * Objectif : absorber le schema drift (colonnes, enums français, FKs
 * dupliqués) via des aliases PostgREST (`jsName:dbName`) et des hints
 * de relation explicites, sans casser le code existant ni les données.
 *
 * Usage progressif :
 *   import { createClient } from '@/lib/supabase/client';
 *   import { q, TABLES, selectCompetitions } from '@/lib/supabase/queries';
 *
 *   const supabase = createClient();
 *   const { data } = await selectCompetitions(supabase).eq('status', 'en cours');
 *
 * Les pages peuvent continuer à appeler supabase.from(...) directement.
 * Ce module est purement additif.
 */

import type { SupabaseClient } from '@supabase/supabase-js';

// ─── Noms de tables (source de vérité = schéma live) ─────────────────────────

export const TABLES = {
  // Compétitions & événements
  competitions: 'competitions',
  tkdEvents: 'tkd_events',
  competitionBrackets: 'competition_brackets',
  competitionFinalResults: 'competition_final_results',
  eventLeaderboards: 'event_leaderboards',
  historicalLeaderboard: 'historical_leaderboard',

  // Inscriptions
  athleteCompetitionEntries: 'athlete_competition_entries',
  poomsaeRegistrations: 'poomsae_registrations',
  casseRegistrations: 'casse_registrations',

  // Tatami & scoring
  tatamiSessions: 'tatami_sessions',
  tatamiMatchSlots: 'tatami_match_slots',
  athleteWeighIns: 'athlete_weigh_ins',

  // Profils & organisations
  userProfiles: 'user_profiles',
  clubs: 'clubs',
  federations: 'federations',

  // Grades & licences
  beltConfig: 'belt_config',
  beltGradingRules: 'belt_grading_rules',
  gradePassages: 'grade_passages',

  // Notifications & audit
  notifications: 'notifications',
  adminAuditEvents: 'admin_audit_events',
} as const;

export type TableName = (typeof TABLES)[keyof typeof TABLES];

// ─── Aliases de colonnes (jsName:dbColumn) ────────────────────────────────────
// Quand le code JS attend un nom historique et que la DB a un autre nom,
// on expose l’alias PostgREST pour que le résultat JSON garde le nom JS.

const COMPETITION_SELECT = [
  'id',
  'name',
  'comp_type',
  'status',
  'date_start',
  'date_end',
  'location',
  'organizer_id',
  'workflow_phase',
  'is_published',
  'created_at',
  'updated_at',
].join(',');

const ENTRY_SELECT = [
  'id',
  'competition_id',
  'athlete_name',
  'athlete_license',
  'club_name',
  'category_name',
  'weight_category',
  'registration_status',
  'created_at',
].join(',');

const POOMSAE_REG_SELECT = [
  'id',
  'competition_id',
  'athlete_name',
  'team_name',
  'club_name',
  'registrant_type',
  'belt_grade',
  'age_category',
  'poomsae_pattern',
  'registration_status',
].join(',');

const TATAMI_SESSION_SELECT = [
  'id',
  'competition_id',
  'tatami_number',
  'tatami_name',
  'tatami_status',
  'current_match_id',
  'red_athlete',
  'red_club',
  'red_score',
  'red_gam_jeom',
  'blue_athlete',
  'blue_club',
  'blue_score',
  'blue_gam_jeom',
  'round_number',
  'time_remaining_secs',
  'is_running',
  'category_name',
  'round_name',
  'referee_name',
  'updated_at',
].join(',');

const USER_PROFILE_SELECT = [
  'id',
  'full_name',
  'email',
  'role',
  'club_id',
  'phone',
  'created_at',
].join(',');

// ─── Hints de relation (FKs dupliqués → PGRST201) ────────────────────────────
// Syntaxe PostgREST : table!fk_constraint_name(...)

export const EMBEDS = {
  /** clubs liés à une compétition via organizer */
  competitionOrganizer: 'clubs!competitions_organizer_id_fkey(id, name, logo_url)',
  /** profil utilisateur avec club */
  profileWithClub: 'clubs!user_profiles_club_id_fkey(id, name)',
} as const;

// ─── Helpers de base ─────────────────────────────────────────────────────────

/**
 * Construit une requête select sur une table avec colonnes optionnelles.
 * Ne lance jamais d’exception : le caller gère error/data comme d’habitude.
 */
export function q(
  client: SupabaseClient,
  table: TableName | string,
  columns = '*',
) {
  return client.from(table).select(columns);
}

/**
 * Select avec aliases explicites.
 * Ex. : selectWithAliases(client, 'competitions', { name: 'nom', status: 'statut' })
 * → select('name:nom, status:statut')
 */
export function selectWithAliases(
  client: SupabaseClient,
  table: TableName | string,
  aliases: Record<string, string>,
  extraColumns: string[] = [],
) {
  const parts = [
    ...Object.entries(aliases).map(([js, db]) => `${js}:${db}`),
    ...extraColumns,
  ];
  return client.from(table).select(parts.join(','));
}

// ─── Requêtes métier fréquentes (additives) ───────────────────────────────────

export function selectCompetitions(client: SupabaseClient, columns = COMPETITION_SELECT) {
  return client.from(TABLES.competitions).select(columns);
}

export function selectCompetitionById(client: SupabaseClient, id: string, columns = COMPETITION_SELECT) {
  return client.from(TABLES.competitions).select(columns).eq('id', id).maybeSingle();
}

export function selectAthleteEntries(
  client: SupabaseClient,
  competitionId: string,
  columns = ENTRY_SELECT,
) {
  return client
    .from(TABLES.athleteCompetitionEntries)
    .select(columns)
    .eq('competition_id', competitionId);
}

export function selectPoomsaeRegistrations(
  client: SupabaseClient,
  competitionId: string,
  columns = POOMSAE_REG_SELECT,
) {
  return client
    .from(TABLES.poomsaeRegistrations)
    .select(columns)
    .eq('competition_id', competitionId);
}

export function selectTatamiSessions(
  client: SupabaseClient,
  competitionId?: string,
  columns = TATAMI_SESSION_SELECT,
) {
  let query = client.from(TABLES.tatamiSessions).select(columns).order('tatami_number');
  if (competitionId) query = query.eq('competition_id', competitionId);
  return query;
}

export function selectTatamiMatchSlots(
  client: SupabaseClient,
  competitionId: string,
  columns = '*',
) {
  return client
    .from(TABLES.tatamiMatchSlots)
    .select(columns)
    .eq('competition_id', competitionId)
    .order('scheduled_time', { ascending: true });
}

export function selectUserProfile(client: SupabaseClient, userId: string, columns = USER_PROFILE_SELECT) {
  return client.from(TABLES.userProfiles).select(columns).eq('id', userId).maybeSingle();
}

export function selectPublishedLeaderboard(
  client: SupabaseClient,
  competitionId?: string,
) {
  let query = client
    .from(TABLES.eventLeaderboards)
    .select('*')
    .eq('is_published', true)
    .order('rank_position');
  if (competitionId) query = query.eq('competition_id', competitionId);
  return query;
}

export function selectBeltConfig(client: SupabaseClient) {
  return client
    .from(TABLES.beltConfig)
    .select('id, label, category, hex_color, text_hex, border_hex, is_active, dan_level, display_order')
    .order('display_order');
}

// ─── Utilitaires d’erreur PostgREST ───────────────────────────────────────────

export type PostgrestErrorCode =
  | '42703' // undefined_column
  | '22P02' // invalid_text_representation (enum)
  | 'PGRST200' // relationship not found
  | 'PGRST201' // ambiguous relationship (multiple FKs)
  | 'PGRST205' // table not found
  | '42P17' // infinite recursion (RLS)
  | string;

export function isSchemaDriftError(error: { code?: string; message?: string } | null): boolean {
  if (!error?.code) return false;
  return ['42703', '22P02', 'PGRST200', 'PGRST201', 'PGRST205', '42P17'].includes(error.code);
}

/**
 * Message utilisateur-friendly pour les erreurs de schema drift.
 * Ne jamais exposer le SQL brut à l’utilisateur final.
 */
export function humanizeSchemaError(error: { code?: string; message?: string } | null): string {
  if (!error) return 'Erreur inconnue.';
  switch (error.code) {
    case '42703':
      return 'Colonne introuvable — le schéma a peut-être évolué. Contactez l’administrateur.';
    case '22P02':
      return 'Valeur d’énumération invalide. Vérifiez le statut ou le type saisi.';
    case 'PGRST200':
    case 'PGRST201':
      return 'Relation de jointure ambiguë ou manquante. Vérifiez les clés étrangères.';
    case 'PGRST205':
      return 'Table introuvable. Le schéma live ne contient pas cet objet.';
    case '42P17':
      return 'Récursion de politique RLS détectée. Un correctif SQL est nécessaire.';
    default:
      return error.message?.slice(0, 120) || 'Erreur serveur.';
  }
}

// ─── Export groupé pour import pratique ───────────────────────────────────────

export const queries = {
  TABLES,
  EMBEDS,
  q,
  selectWithAliases,
  selectCompetitions,
  selectCompetitionById,
  selectAthleteEntries,
  selectPoomsaeRegistrations,
  selectTatamiSessions,
  selectTatamiMatchSlots,
  selectUserProfile,
  selectPublishedLeaderboard,
  selectBeltConfig,
  isSchemaDriftError,
  humanizeSchemaError,
} as const;

export default queries;

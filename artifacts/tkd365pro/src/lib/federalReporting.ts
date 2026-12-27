// Calculs purs des rapports fédéraux. Aucune valeur de repli : une source en
// échec rend les jeux de données et indicateurs qui en dépendent indisponibles.

export type Row = Record<string, any>;

export const SOURCE_KEYS = [
  'athletes', 'clubs', 'ligues', 'competitions', 'workflows', 'entries',
  'finalResults', 'poomsaeResults', 'casseResults', 'gradePassages', 'examSessions',
  'participationFees', 'memberInvoices', 'competitionInvoices', 'renewalPayments',
  'manualPayments', 'entryPayments', 'adminAudit', 'timelineAudit',
] as const;
export type SourceKey = (typeof SOURCE_KEYS)[number];
/** `null` = la source n'a pas pu être lue. */
export type Sources = Record<SourceKey, Row[] | null>;

export type Cell = string | number;
export interface Dataset {
  id: DatasetId;
  title: string;
  columns: string[];
  /** Index des colonnes de montants en FCFA. */
  money?: number[];
  rows: Cell[][] | null;
  empty: string;
  note?: string;
}
export interface Kpi {
  id: KpiId;
  label: string;
  value: number | null;
  format?: 'money' | 'percent';
  hint?: string;
}

export type DatasetId =
  | 'athletesByLeague' | 'athletesByBelt' | 'athleteRegistry' | 'clubRegistry' | 'regions'
  | 'competitions' | 'disciplines' | 'results' | 'athleteRanking' | 'clubMedals'
  | 'grades' | 'examSessions' | 'financeSummary' | 'financeOperations' | 'auditLog' | 'federalStats';

export type KpiId =
  | 'athletes' | 'activeAthletes' | 'activeLicenses' | 'linkedAthletes' | 'activeClubs' | 'activeLeagues'
  | 'competitions' | 'entries' | 'approvedEntries' | 'results' | 'medals' | 'gradeSuccess'
  | 'billed' | 'collected' | 'outstanding' | 'overdue';

export const ALL_SEASONS = 'all';

const text = (value: unknown) => String(value ?? '').trim();
const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const norm = (value: unknown) => text(value).toLocaleLowerCase('fr');
const day = (value: unknown) => text(value).slice(0, 10);

/** Saisons civiles (1er janvier – 31 décembre). Une date absente n'est comptée que sur « toutes ». */
export function inSeason(date: unknown, season: string): boolean {
  return season === ALL_SEASONS || text(date).startsWith(`${season}-`);
}

const ATHLETE_STATUS: Record<string, string> = { actif: 'Actif', inactif: 'Inactif', suspendu: 'Suspendu' };
const MEDALS: Record<string, 'gold' | 'silver' | 'bronze'> = {
  gold: 'gold', or: 'gold', silver: 'silver', argent: 'silver', bronze: 'bronze',
};
const MEDAL_LABEL = { gold: 'Or', silver: 'Argent', bronze: 'Bronze' };

// ─── Résultats homologués ───────────────────────────────────────────────────

export interface OfficialResult {
  competitionId: string;
  competition: string;
  date: string;
  discipline: string;
  category: string;
  athleteKey: string;
  athlete: string;
  club: string;
  rank: number | null;
  medal: 'gold' | 'silver' | 'bronze' | null;
  points: number;
}

const OFFICIAL_PHASES = new Set(['published', 'archived']);

/**
 * Un résultat est homologué si sa compétition a passé la porte officielle
 * (phase « published » ou « archived ») ; la table commune exige en plus
 * `publish_status = published`.
 */
export function officialResults(sources: Sources): OfficialResult[] | null {
  const { workflows, competitions, finalResults, poomsaeResults, casseResults } = sources;
  if (!workflows || !competitions || !finalResults || !poomsaeResults || !casseResults) return null;
  const official = new Set(workflows.filter((w) => OFFICIAL_PHASES.has(w.phase)).map((w) => w.competition_id));
  const competitionById = new Map(competitions.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const output: OfficialResult[] = [];
  const add = (row: Row, discipline: string) => {
    if (!official.has(row.competition_id)) return;
    const key = [row.competition_id, norm(discipline), norm(row.category_name), norm(row.athlete_name)].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const competition = competitionById.get(row.competition_id);
    output.push({
      competitionId: row.competition_id,
      competition: text(competition?.name) || '—',
      date: day(competition?.date_start),
      discipline,
      category: text(row.category_name),
      athleteKey: row.athlete_id || `${norm(row.athlete_name)}|${norm(row.athlete_club)}`,
      athlete: text(row.athlete_name),
      club: text(row.athlete_club),
      rank: row.final_rank ?? null,
      medal: MEDALS[norm(row.medal)] ?? null,
      points: num(row.ranking_points_awarded),
    });
  };
  finalResults
    .filter((r) => r.publish_status === 'published')
    .forEach((r) => add(r, text(r.event_type) || text(competitionById.get(r.competition_id)?.comp_type)));
  poomsaeResults.forEach((r) => add(r, 'Poomsae'));
  casseResults.forEach((r) => add(r, 'Casse'));
  return output;
}

// ─── Finances ───────────────────────────────────────────────────────────────

export interface FinanceLine {
  source: string;
  date: string;
  label: string;
  status: string;
  billed: number;
  collected: number;
  outstanding: number;
  overdue: number;
}

const FCFA_CODES = new Set(['', 'xof', 'fcfa', 'cfa', 'f cfa']);
const STATUS_LABEL: Record<string, string> = {
  en_attente: 'En attente', payé: 'Payé', paye: 'Payé', exonéré: 'Exonéré', exonere: 'Exonéré',
  annulé: 'Annulé', annule: 'Annulé', en_retard: 'En retard', brouillon: 'Brouillon', envoyée: 'Envoyée',
  payée: 'Payée', annulée: 'Annulée', confirmed: 'Confirmé', draft: 'Brouillon',
  pending_confirmation: 'À confirmer', rejected: 'Rejeté', cancelled: 'Annulé', paid: 'Payé',
  pending_verification: 'À vérifier', unpaid: 'Non payé', refunded: 'Remboursé', waived: 'Exonéré',
};
const VOID_STATUSES = new Set(['annulé', 'annule', 'annulée', 'exonéré', 'exonere', 'brouillon']);
const SETTLED_STATUSES = new Set(['payé', 'paye', 'payée']);
const CANCELLED_STATUSES = new Set(['annulé', 'annule', 'annulée']);
const MOBILE_MONEY = /mobile|orange|mtn|momo|moov|wave|flooz/i;

/**
 * Déclaration de paiement que le personnel n'a pas encore validée : le montant
 * qu'elle annonce n'est pas un encaissement.
 */
function isUnvalidatedDeclaration(row: Row): boolean {
  return row.payment_status === 'en_attente' && Boolean(
    text(row.mobile_money_transaction_code) || text(row.renewal_type) || text(row.rejection_reason)
    || MOBILE_MONEY.test(text(row.payment_method)),
  );
}

export function financeLines(sources: Sources, today: string): { lines: FinanceLine[]; foreign: number } | null {
  const { participationFees, memberInvoices, competitionInvoices, renewalPayments, manualPayments, entryPayments } = sources;
  if (!participationFees || !memberInvoices || !competitionInvoices || !renewalPayments || !manualPayments || !entryPayments) {
    return null;
  }
  const lines: FinanceLine[] = [];
  const obligation = (
    source: string, date: unknown, label: unknown, status: string,
    due: unknown, paid: unknown, dueDate: unknown, declared = false,
  ) => {
    const voided = VOID_STATUSES.has(status);
    const settled = SETTLED_STATUSES.has(status);
    // Plusieurs écrans marquent « payé » sans saisir le montant : le dû fait alors foi.
    const collected = CANCELLED_STATUSES.has(status) || declared ? 0
      : settled ? num(paid) || num(due) : num(paid);
    const outstanding = voided || settled ? 0 : Math.max(num(due) - collected, 0);
    const late = status === 'en_retard' || (day(dueDate) !== '' && day(dueDate) < today);
    lines.push({
      source,
      date: day(date),
      label: text(label),
      status: STATUS_LABEL[status] ?? status,
      billed: voided ? 0 : num(due),
      collected,
      outstanding,
      overdue: late ? outstanding : 0,
    });
  };
  participationFees.forEach((r) => obligation('Frais de participation', r.due_date || r.created_at, r.label,
    text(r.payment_status), r.amount_due, r.amount_paid, r.due_date, isUnvalidatedDeclaration(r)));
  memberInvoices.forEach((r) => obligation('Factures membres', r.due_date || r.created_at,
    [r.invoice_number, r.label].filter(Boolean).join(' · '), text(r.payment_status), r.amount_due, r.amount_paid, r.due_date));
  competitionInvoices.forEach((r) => obligation('Factures de compétition', r.issue_date || r.created_at,
    r.invoice_number, text(r.invoice_status), r.total_amount, r.amount_paid, r.due_date));
  renewalPayments.forEach((r) => obligation('Renouvellements', r.paid_date || r.created_at, r.label || r.renewal_type,
    text(r.payment_status), r.amount_due, r.amount_paid, null, isUnvalidatedDeclaration({ ...r, renewal_type: null })));

  const receipt = (source: string, date: unknown, label: unknown, status: string, amount: number) =>
    lines.push({ source, date: day(date), label: text(label), status: STATUS_LABEL[status] ?? status,
      billed: 0, collected: amount, outstanding: 0, overdue: 0 });

  let foreign = 0;
  manualPayments.forEach((r) => {
    if (!FCFA_CODES.has(norm(r.currency))) { foreign += 1; return; }
    // Un paiement rattaché à un frais figure déjà dans le montant réglé de ce frais.
    if (r.participation_fee_id) return;
    receipt('Paiements saisis', r.payment_date || r.created_at, r.payment_ref || r.description,
      text(r.status), r.status === 'confirmed' ? num(r.amount) : 0);
  });
  entryPayments.forEach((r) => {
    const status = text(r.entry?.payment_status);
    receipt('Inscriptions publiques', r.payment_date || r.created_at, r.payment_ref, status,
      status === 'paid' ? num(r.amount) : 0);
  });
  return { lines, foreign };
}

// ─── Construction du rapport ────────────────────────────────────────────────

function group<T>(items: T[], keyOf: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  items.forEach((item) => {
    const key = keyOf(item);
    const bucket = map.get(key);
    if (bucket) bucket.push(item);
    else map.set(key, [item]);
  });
  return map;
}

const byText = (a: Cell[], b: Cell[]) => String(a[0]).localeCompare(String(b[0]), 'fr');

export function buildFederalReport(sources: Sources, season: string, today: string) {
  const { athletes, clubs, ligues, competitions, entries, gradePassages, examSessions, adminAudit, timelineAudit } = sources;
  const clubById = new Map((clubs ?? []).map((c) => [c.id, c]));
  const ligueById = new Map((ligues ?? []).map((l) => [l.id, l]));
  const UNLINKED = 'Non rattaché';
  const ligueOfClub = (club: Row | undefined) =>
    text(ligueById.get(club?.ligue_id)?.name) || text(club?.ligue_name) || UNLINKED;
  const ligueOfAthlete = (a: Row) => (clubById.has(a.club_id) ? ligueOfClub(clubById.get(a.club_id)) : UNLINKED);

  const results = officialResults(sources)?.filter((r) => inSeason(r.date, season)) ?? null;
  const medals = results?.filter((r) => r.medal) ?? null;
  const seasonCompetitions = competitions?.filter((c) => inSeason(c.date_start, season)) ?? null;
  const competitionIds = new Set((seasonCompetitions ?? []).map((c) => c.id));
  const seasonEntries = entries && seasonCompetitions
    ? entries.filter((e) => (season === ALL_SEASONS ? true : competitionIds.has(e.competition_id)))
    : null;
  const isApproved = (e: Row) => e.entry_status === 'approved' || e.admin_approval_status === 'approved';
  const passages = gradePassages?.filter((g) => inSeason(g.exam_date || g.created_at, season)) ?? null;
  const passed = passages?.filter((g) => g.exam_result === 'reçu').length ?? 0;
  const failed = passages?.filter((g) => g.exam_result === 'ajourné').length ?? 0;
  const finance = financeLines(sources, today);
  const money = finance?.lines.filter((l) => inSeason(l.date, season)) ?? null;
  const total = (key: 'billed' | 'collected' | 'outstanding' | 'overdue') =>
    money ? money.reduce((sum, l) => sum + l[key], 0) : null;
  const count = <T,>(rows: T[] | null, predicate: (row: T) => boolean = () => true) =>
    rows ? rows.filter(predicate).length : null;

  const registry = 'Registre actuel, indépendant de la saison.';
  const kpis: Kpi[] = [
    { id: 'athletes', label: 'Athlètes enregistrés', value: count(athletes), hint: registry },
    { id: 'activeAthletes', label: 'Athlètes actifs', value: count(athletes, (a) => a.status === 'actif'), hint: registry },
    { id: 'activeLicenses', label: 'Licences actives', value: count(athletes, (a) => a.license_status === 'active'
        && (!a.license_expiry_date || day(a.license_expiry_date) >= today)), hint: registry },
    { id: 'linkedAthletes', label: 'Athlètes rattachés à un club', value: athletes && clubs
        ? athletes.filter((a) => clubById.has(a.club_id)).length : null, hint: 'Lien vers un club du registre.' },
    { id: 'activeClubs', label: 'Clubs actifs', value: count(clubs, (c) => c.status === 'actif'), hint: registry },
    { id: 'activeLeagues', label: 'Ligues actives', value: count(ligues, (l) => l.status === 'actif'), hint: registry },
    { id: 'competitions', label: 'Compétitions', value: seasonCompetitions?.length ?? null },
    { id: 'entries', label: 'Inscriptions en compétition', value: seasonEntries?.length ?? null },
    { id: 'approvedEntries', label: 'Inscriptions approuvées', value: count(seasonEntries, isApproved) },
    { id: 'results', label: 'Résultats homologués', value: results?.length ?? null },
    { id: 'medals', label: 'Médailles homologuées', value: medals?.length ?? null },
    { id: 'gradeSuccess', label: 'Réussite aux grades', format: 'percent',
      value: passages && passed + failed > 0 ? Math.round((passed / (passed + failed)) * 100) : null,
      hint: passages ? `${passed} reçus sur ${passed + failed} résultats rendus.` : undefined },
    { id: 'billed', label: 'Montant appelé', value: total('billed'), format: 'money' },
    { id: 'collected', label: 'Montant encaissé', value: total('collected'), format: 'money' },
    { id: 'outstanding', label: 'Reste à encaisser', value: total('outstanding'), format: 'money' },
    { id: 'overdue', label: 'Dont en retard', value: total('overdue'), format: 'money' },
  ];

  const noOfficial = 'Aucun résultat homologué sur cette période. Les résultats apparaissent après leur publication officielle.';

  const leagueNames = athletes && clubs && ligues
    ? [...new Set([...ligues.map((l) => text(l.name)), ...clubs.map(ligueOfClub), ...athletes.map(ligueOfAthlete)])]
    : null;
  const regionRows: Cell[][] | null = leagueNames && leagueNames.map((name): Cell[] => {
    const ligue = ligues!.find((l) => text(l.name) === name);
    const own = clubs!.filter((c) => ligueOfClub(c) === name);
    return [name, text(ligue?.region) || '—', own.length, own.filter((c) => c.status === 'actif').length,
      athletes!.filter((a) => ligueOfAthlete(a) === name).length];
  }).sort(byText);

  const competitionRows: Cell[][] | null = seasonCompetitions && seasonEntries && results
    ? seasonCompetitions.map((c): Cell[] => {
        const own = seasonEntries.filter((e) => e.competition_id === c.id);
        return [day(c.date_start) || '—', text(c.name), text(c.comp_type), text(c.level) || '—', text(c.status),
          own.length, own.filter(isApproved).length, results.filter((r) => r.competitionId === c.id).length];
      }).sort(byText)
    : null;

  const disciplineRows: Cell[][] | null = seasonCompetitions && seasonEntries && results
    ? [...group(seasonCompetitions, (c) => text(c.comp_type) || '—')].map(([name, list]): Cell[] => {
        const ids = new Set(list.map((c) => c.id));
        const own = results.filter((r) => ids.has(r.competitionId));
        return [name, list.length, seasonEntries.filter((e) => ids.has(e.competition_id)).length,
          own.length, own.filter((r) => r.medal).length];
      }).sort(byText)
    : null;

  const medalCount = (list: OfficialResult[], medal: OfficialResult['medal']) => list.filter((r) => r.medal === medal).length;
  const ranking = (list: OfficialResult[], keyOf: (r: OfficialResult) => string, label: (r: OfficialResult) => Cell[]) =>
    [...group(list, keyOf).values()]
      .map((own) => ({
        label: label(own[0]),
        gold: medalCount(own, 'gold'), silver: medalCount(own, 'silver'), bronze: medalCount(own, 'bronze'),
        points: own.reduce((sum, r) => sum + r.points, 0),
      }))
      .sort((a, b) => b.points - a.points || b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze)
      .map((r, index): Cell[] => [index + 1, ...r.label, r.gold, r.silver, r.bronze, r.points]);

  const datasets: Dataset[] = [
    { id: 'athletesByLeague', title: 'Athlètes par ligue', columns: ['Ligue', 'Athlètes', 'Actifs', 'Femmes', 'Hommes'],
      rows: athletes && clubs && ligues
        ? [...group(athletes, ligueOfAthlete)].map(([name, list]): Cell[] => [name, list.length,
            list.filter((a) => a.status === 'actif').length, list.filter((a) => a.gender === 'F').length,
            list.filter((a) => a.gender === 'H' || a.gender === 'M').length]).sort(byText)
        : null,
      empty: 'Aucun athlète enregistré.' },
    { id: 'athletesByBelt', title: 'Athlètes par grade', columns: ['Grade', 'Athlètes', 'Actifs'],
      rows: athletes && [...group(athletes, (a) => text(a.belt) || 'Non renseigné')]
        .map(([belt, list]): Cell[] => [belt, list.length, list.filter((a) => a.status === 'actif').length]).sort(byText),
      empty: 'Aucun athlète enregistré.' },
    { id: 'athleteRegistry', title: 'Registre des athlètes',
      columns: ['Nom', 'N° de licence', 'Club', 'Ligue', 'Grade', 'Sexe', 'Statut', 'Licence'],
      rows: athletes && athletes.map((a): Cell[] => [text(a.name), text(a.license_no) || '—',
        text(clubById.get(a.club_id)?.name) || text(a.club) || '—',
        clubById.has(a.club_id) ? ligueOfAthlete(a) : text(a.ligue) || '—', text(a.belt) || '—', text(a.gender) || '—',
        ATHLETE_STATUS[a.status] ?? text(a.status), text(a.license_status) || '—']).sort(byText),
      empty: 'Aucun athlète enregistré.' },
    { id: 'clubRegistry', title: 'Registre des clubs', columns: ['Club', 'Ville', 'Ligue', 'Statut', 'Athlètes rattachés'],
      rows: clubs && ligues && athletes
        ? clubs.map((c): Cell[] => [text(c.name), text(c.city) || '—', ligueOfClub(c),
            ATHLETE_STATUS[c.status] ?? text(c.status), athletes.filter((a) => a.club_id === c.id).length]).sort(byText)
        : null,
      empty: 'Aucun club enregistré.' },
    { id: 'regions', title: 'Répartition par ligue et région',
      columns: ['Ligue', 'Région', 'Clubs', 'Clubs actifs', 'Athlètes'], rows: regionRows, empty: 'Aucune ligue ni club enregistré.' },
    { id: 'competitions', title: 'Compétitions et inscriptions',
      columns: ['Date', 'Compétition', 'Discipline', 'Niveau', 'Statut', 'Inscriptions', 'Approuvées', 'Résultats homologués'],
      rows: competitionRows, empty: 'Aucune compétition sur cette période.' },
    { id: 'disciplines', title: 'Activité par discipline',
      columns: ['Discipline', 'Compétitions', 'Inscriptions', 'Résultats homologués', 'Médailles'],
      rows: disciplineRows, empty: 'Aucune compétition sur cette période.' },
    { id: 'results', title: 'Résultats homologués',
      columns: ['Date', 'Compétition', 'Discipline', 'Catégorie', 'Rang', 'Athlète', 'Club', 'Médaille', 'Points'],
      rows: results && [...results]
        .sort((a, b) => b.date.localeCompare(a.date) || a.category.localeCompare(b.category, 'fr') || num(a.rank) - num(b.rank))
        .map((r): Cell[] => [r.date || '—', r.competition, r.discipline, r.category, r.rank ?? '—', r.athlete, r.club || '—',
          r.medal ? MEDAL_LABEL[r.medal] : '—', r.points]),
      empty: noOfficial },
    { id: 'athleteRanking', title: 'Classement des athlètes',
      columns: ['Rang', 'Athlète', 'Club', 'Or', 'Argent', 'Bronze', 'Points'],
      rows: results && ranking(results, (r) => r.athleteKey, (r) => [r.athlete, r.club || '—']), empty: noOfficial },
    { id: 'clubMedals', title: 'Médailles par club', columns: ['Rang', 'Club', 'Or', 'Argent', 'Bronze', 'Points'],
      rows: medals && ranking(medals.filter((r) => r.club), (r) => norm(r.club), (r) => [r.club]), empty: noOfficial },
    { id: 'grades', title: 'Passages de grades',
      columns: ['Date', 'Candidat', 'N° de licence', 'Club', 'Grade actuel', 'Grade visé', 'Résultat'],
      rows: passages && passages.map((g): Cell[] => [day(g.exam_date) || '—', text(g.candidate_name), text(g.license_no) || '—',
        text(g.club) || '—', text(g.current_belt) || '—', text(g.target_belt) || '—', text(g.exam_result) || '—']),
      empty: 'Aucun passage de grade sur cette période.' },
    { id: 'examSessions', title: 'Sessions d’examen', columns: ['Date', 'Session', 'Lieu', 'État'],
      rows: examSessions && examSessions.filter((s) => inSeason(s.exam_date, season))
        .map((s): Cell[] => [day(s.exam_date) || '—', text(s.title), text(s.location) || '—',
          text(s.workflow_status).replace(/_/g, ' ')]),
      empty: 'Aucune session d’examen sur cette période.' },
    { id: 'financeSummary', title: 'Synthèse financière par registre',
      columns: ['Registre', 'Opérations', 'Appelé', 'Encaissé', 'Reste à encaisser', 'En retard'], money: [2, 3, 4, 5],
      rows: money && [...group(money, (l) => l.source)].map(([source, list]): Cell[] => [source, list.length,
        ...(['billed', 'collected', 'outstanding', 'overdue'] as const).map((k) => list.reduce((s, l) => s + l[k], 0))]),
      empty: 'Aucune opération financière sur cette période.',
      note: finance && finance.foreign > 0
        ? `${finance.foreign} paiement(s) saisi(s) dans une autre devise que le FCFA sont exclus des montants.`
        : undefined },
    { id: 'financeOperations', title: 'Journal des opérations',
      columns: ['Date', 'Registre', 'Libellé', 'État', 'Appelé', 'Encaissé', 'Reste à encaisser'], money: [4, 5, 6],
      rows: money && [...money].sort((a, b) => b.date.localeCompare(a.date))
        .map((l): Cell[] => [l.date || '—', l.source, l.label || '—', l.status, l.billed, l.collected, l.outstanding]),
      empty: 'Aucune opération financière sur cette période.',
      note: 'Date retenue : échéance, émission ou paiement. Les registres ne sont pas rapprochés entre eux.' },
    { id: 'auditLog', title: 'Journal d’audit', columns: ['Date (UTC)', 'Auteur', 'Rôle', 'Action', 'Cible', 'Description'],
      rows: adminAudit && timelineAudit
        ? [
            ...adminAudit.map((r): Row => ({ ...r, action: r.action_type })),
            ...timelineAudit.map((r): Row => ({ ...r, action: r.event_type, target: r.target_name })),
          ]
            .filter((r) => inSeason(r.created_at, season))
            .sort((a, b) => text(b.created_at).localeCompare(text(a.created_at)))
            .map((r): Cell[] => [text(r.created_at).slice(0, 16).replace('T', ' '), text(r.actor_name) || '—',
              text(r.actor_role) || '—', text(r.action), text(r.target) || '—', text(r.description) || '—'])
        : null,
      empty: 'Aucun événement d’audit sur cette période.' },
  ];

  // Synthèse exportable : uniquement les indicateurs réellement calculés.
  const unavailable = kpis.some((k) => k.value === null && k.id !== 'gradeSuccess') || passages === null;
  datasets.push({
    id: 'federalStats', title: 'Statistiques fédérales', columns: ['Indicateur', 'Valeur'],
    rows: unavailable ? null : kpis.filter((k) => k.value !== null).map((k): Cell[] => [
      k.label + (k.format === 'money' ? ' (FCFA)' : k.format === 'percent' ? ' (%)' : ''),
      Math.round(k.value as number)]),
    empty: 'Aucune statistique à exporter.',
  });

  return { kpis, datasets };
}

// ─── CSV ────────────────────────────────────────────────────────────────────

export function toCsv(columns: string[], rows: readonly Cell[][]): string {
  const escape = (value: Cell) => {
    let out = String(value);
    // Neutralise les formules interprétées par les tableurs.
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(out) && out !== '-') out = `'${out}`;
    return /[;"\r\n]/.test(out) ? `"${out.replace(/"/g, '""')}"` : out;
  };
  return [columns, ...rows].map((row) => row.map(escape).join(';')).join('\r\n');
}

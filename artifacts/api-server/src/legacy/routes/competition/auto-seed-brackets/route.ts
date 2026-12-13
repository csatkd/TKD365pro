// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';

/**
 * POST /api/competition/auto-seed-brackets
 *
 * Automatically seeds and generates brackets from approved registrations
 * grouped by competition category when the phase transitions to 'draws'.
 *
 * Body: { competition_id: string }
 *
 * Logic:
 *  1. Fetch all approved entries for the competition
 *  2. Group by category (text field)
 *  3. For each category, fetch the competition_categories record for bracket_type
 *  4. Seed participants (by rank/license if available, else alphabetical)
 *  5. Generate bracket_data (rounds + matches) using single_elimination by default
 *  6. Upsert into competition_brackets (skip if already generated)
 *
 * Returns: { success, generated: [{category, participants_count, bracket_type}], skipped: string[] }
 */

interface Participant {
  id: string;
  name: string;
  club: string;
  seed?: number;
  athlete_id?: string;
}

interface BracketMatch {
  match_id: string;
  position: number;
  red: string;
  blue: string;
  red_id?: string;
  blue_id?: string;
  winner?: string | null;
}

interface Round {
  round_number: number;
  round_name: string;
  matches: BracketMatch[];
}

interface BracketData {
  rounds: Round[];
  participants: Participant[];
}

type BracketType = 'single_elimination' | 'double_elimination' | 'repechage' | 'round_robin' | 'pool_play';

// ─── Round name helper ────────────────────────────────────────────────────────

function getRoundName(roundNum: number, totalRounds: number): string {
  const remaining = totalRounds - roundNum + 1;
  if (remaining === 1) return 'Finale';
  if (remaining === 2) return 'Demi-finales';
  if (remaining === 3) return 'Quarts de finale';
  return `Tour ${roundNum}`;
}

// ─── Bracket generator ────────────────────────────────────────────────────────

function generateBracketData(participants: Participant[], bracketType: BracketType): BracketData {
  // Seed participants: already sorted by seed (ascending), BYEs fill gaps to next power of 2
  const seeded = [...participants];

  if (bracketType === 'round_robin') {
    const matches: BracketMatch[] = [];
    let pos = 1;
    for (let i = 0; i < seeded.length; i++) {
      for (let j = i + 1; j < seeded.length; j++) {
        matches.push({
          match_id: `rr_m${pos}`,
          position: pos,
          red: seeded[i].name,
          blue: seeded[j].name,
          red_id: seeded[i].athlete_id,
          blue_id: seeded[j].athlete_id,
          winner: null,
        });
        pos++;
      }
    }
    return {
      rounds: [{ round_number: 1, round_name: 'Round Robin', matches }],
      participants: seeded,
    };
  }

  // Single / double elimination / repechage — build single-elim bracket with BYEs
  const nextPow2 = Math.pow(2, Math.ceil(Math.log2(Math.max(seeded.length, 2))));
  const totalRounds = Math.log2(nextPow2);

  // Pad with BYEs
  const padded: (Participant | null)[] = [...seeded];
  while (padded.length < nextPow2) padded.push(null);

  const rounds: Round[] = [];
  let currentSlots = padded;
  let roundNum = 1;

  while (currentSlots.length > 1) {
    const matches: BracketMatch[] = [];
    const nextSlots: (Participant | null)[] = [];

    for (let i = 0; i < currentSlots.length; i += 2) {
      const red = currentSlots[i];
      const blue = currentSlots[i + 1];
      const matchId = `r${roundNum}_m${Math.floor(i / 2) + 1}`;

      if (!red && !blue) {
        nextSlots.push(null);
        continue;
      }

      // Auto-advance if one side is BYE
      if (!blue) {
        nextSlots.push(red);
        // Still record the match as a walkover
        matches.push({
          match_id: matchId,
          position: Math.floor(i / 2) + 1,
          red: red!.name,
          blue: 'BYE',
          red_id: red?.athlete_id,
          blue_id: undefined,
          winner: red!.name,
        });
        continue;
      }
      if (!red) {
        nextSlots.push(blue);
        matches.push({
          match_id: matchId,
          position: Math.floor(i / 2) + 1,
          red: 'BYE',
          blue: blue.name,
          red_id: undefined,
          blue_id: blue?.athlete_id,
          winner: blue.name,
        });
        continue;
      }

      matches.push({
        match_id: matchId,
        position: Math.floor(i / 2) + 1,
        red: red.name,
        blue: blue.name,
        red_id: red.athlete_id,
        blue_id: blue.athlete_id,
        winner: null,
      });
      nextSlots.push(null); // TBD winner
    }

    if (matches.length > 0) {
      rounds.push({
        round_number: roundNum,
        round_name: getRoundName(roundNum, totalRounds),
        matches,
      });
    }

    currentSlots = nextSlots;
    roundNum++;
  }

  // For repechage: add a consolation bracket (simplified — losers of semis)
  if (bracketType === 'repechage' && rounds.length >= 2) {
    const semiRound = rounds[rounds.length - 2];
    if (semiRound && semiRound.matches.length >= 2) {
      rounds.push({
        round_number: roundNum,
        round_name: 'Repêchage (Bronze)',
        matches: [
          {
            match_id: `repechage_bronze`,
            position: 1,
            red: `Perdant ${semiRound.matches[0].match_id}`,
            blue: `Perdant ${semiRound.matches[1].match_id}`,
            winner: null,
          },
        ],
      });
    }
  }

  return { rounds, participants: seeded };
}

// ─── Seeding logic ────────────────────────────────────────────────────────────

function seedParticipants(participants: Participant[]): Participant[] {
  // Participants with explicit seed come first (ascending), then unseeded alphabetically
  const withSeed = participants.filter(p => p.seed != null).sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99));
  const withoutSeed = participants.filter(p => p.seed == null).sort((a, b) => a.name.localeCompare(b.name));
  return [...withSeed, ...withoutSeed].map((p, idx) => ({ ...p, seed: idx + 1 }));
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { competition_id } = body as { competition_id: string };

    if (!competition_id) {
      return NextResponse.json({ success: false, error: 'competition_id est requis' }, { status: 400 });
    }

    const supabase = await createClient();

    // Auth check
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    // 1. Fetch all approved entries for this competition
    const { data: entries, error: entriesError } = await supabase
      .from('athlete_competition_entries')
      .select('id, athlete_id, category, competition_name')
      .eq('competition_id', competition_id)
      .eq('admin_approval_status', 'approved');

    if (entriesError) {
      return NextResponse.json({ success: false, error: 'Erreur lors de la récupération des inscriptions' }, { status: 500 });
    }

    if (!entries || entries.length === 0) {
      return NextResponse.json({
        success: false,
        error: 'Aucune inscription approuvée trouvée pour cette compétition',
      }, { status: 422 });
    }

    // 2. Fetch athlete profiles for names/clubs
    const athleteIds = [...new Set(entries.map(e => e.athlete_id).filter(Boolean))];
    const { data: athleteProfiles } = await supabase
      .from('athletes')
      .select('id, full_name, club_id')
      .in('id', athleteIds);

    // Fetch club names
    const clubIds = [...new Set((athleteProfiles ?? []).map(a => a.club_id).filter(Boolean))];
    let clubMap: Record<string, string> = {};
    if (clubIds.length > 0) {
      const { data: clubs } = await supabase
        .from('clubs')
        .select('id, name')
        .in('id', clubIds);
      clubMap = Object.fromEntries((clubs ?? []).map(c => [c.id, c.name]));
    }

    const athleteMap: Record<string, { name: string; club: string }> = {};
    for (const a of athleteProfiles ?? []) {
      athleteMap[a.id] = {
        name: a.full_name ?? 'Athlète inconnu',
        club: clubMap[a.club_id] ?? '',
      };
    }

    // 3. Fetch competition categories for bracket_type lookup
    const { data: categories } = await supabase
      .from('competition_categories')
      .select('id, name, bracket_type, is_active')
      .eq('competition_id', competition_id)
      .eq('is_active', true);

    const categoryMap: Record<string, { bracket_type: BracketType; id: string }> = {};
    for (const cat of categories ?? []) {
      categoryMap[cat.name] = {
        bracket_type: (cat.bracket_type as BracketType) ?? 'single_elimination',
        id: cat.id,
      };
    }

    // 4. Group entries by category
    const grouped: Record<string, typeof entries> = {};
    for (const entry of entries) {
      const cat = entry.category ?? 'Sans catégorie';
      if (!grouped[cat]) grouped[cat] = [];
      grouped[cat].push(entry);
    }

    // 5. Check existing brackets (skip already generated ones)
    const { data: existingBrackets } = await supabase
      .from('competition_brackets')
      .select('category_name, is_generated')
      .eq('competition_id', competition_id)
      .eq('is_generated', true);

    const alreadyGenerated = new Set((existingBrackets ?? []).map(b => b.category_name));

    const generated: Array<{ category: string; participants_count: number; bracket_type: string }> = [];
    const skipped: string[] = [];
    const errors: Array<{ category: string; error: string }> = [];

    // 6. Generate and upsert brackets per category
    for (const [categoryName, categoryEntries] of Object.entries(grouped)) {
      if (alreadyGenerated.has(categoryName)) {
        skipped.push(categoryName);
        continue;
      }

      if (categoryEntries.length < 2) {
        // Need at least 2 participants for a bracket
        errors.push({ category: categoryName, error: 'Moins de 2 participants approuvés' });
        continue;
      }

      const bracketType = categoryMap[categoryName]?.bracket_type ?? 'single_elimination';

      // Build participants list
      const participants: Participant[] = categoryEntries.map((entry, idx) => {
        const profile = athleteMap[entry.athlete_id] ?? { name: `Athlète #${idx + 1}`, club: '' };
        return {
          id: entry.id,
          athlete_id: entry.athlete_id,
          name: profile.name,
          club: profile.club,
          seed: undefined, // Will be assigned by seedParticipants
        };
      });

      const seededParticipants = seedParticipants(participants);
      const bracketData = generateBracketData(seededParticipants, bracketType);

      // Upsert into competition_brackets
      const { error: upsertError } = await supabase
        .from('competition_brackets')
        .upsert(
          {
            competition_id,
            category_name: categoryName,
            bracket_type: bracketType,
            bracket_data: bracketData,
            participants_count: seededParticipants.length,
            is_generated: true,
            generated_at: new Date().toISOString(),
            notes: `Auto-généré depuis ${seededParticipants.length} inscriptions approuvées lors de la transition vers la phase Tirages`,
          },
          { onConflict: 'competition_id,category_name', ignoreDuplicates: false }
        );

      if (upsertError) {
        errors.push({ category: categoryName, error: upsertError.message });
        continue;
      }

      generated.push({
        category: categoryName,
        participants_count: seededParticipants.length,
        bracket_type: bracketType,
      });
    }

    // 7. Log the auto-generation in audit
    await supabase.from('competition_workflow_audit_log').insert({
      competition_id,
      from_step: 'closed',
      to_step: 'draws',
      transitioned_by: user.id,
      transitioned_at: new Date().toISOString(),
      notes: `Auto-génération brackets: ${generated.length} catégorie(s) générée(s), ${skipped.length} ignorée(s)`,
      prerequisites_checked: {},
      metadata: {
        auto_seeded: true,
        generated_categories: generated.map(g => g.category),
        skipped_categories: skipped,
        error_categories: errors.map(e => e.category),
        user_email: user.email ?? '',
      },
    }).then(() => {}); // non-blocking

    return NextResponse.json({
      success: true,
      generated,
      skipped,
      errors,
      message: `${generated.length} bracket(s) auto-généré(s) depuis les inscriptions approuvées`,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Erreur interne du serveur';
    console.error('[auto-seed-brackets] Error:', message);
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

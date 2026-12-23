// @ts-nocheck -- ported API route; input validation is performed before writes.
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { logger } from '../../../../lib/logger';
import {
  generateBracketData,
  groupEntriesByCategory,
  type BracketType,
  type CompetitionCategory,
  type Participant,
} from './bracketGeneration';

/**
 * POST /api/competition/auto-seed-brackets
 *
 * Generates brackets from approved entries, resolving the linked active
 * competition category before grouping participants.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const competition_id = body?.competition_id;
    const category_id = body?.category_id;
    const requestedBracketType = body?.bracket_type;

    if (typeof competition_id !== 'string' || !competition_id.trim()) {
      return NextResponse.json(
        { success: false, error: 'competition_id est requis' },
        { status: 400 },
      );
    }
    if (category_id != null && (typeof category_id !== 'string' || !category_id.trim())) {
      return NextResponse.json(
        { success: false, error: 'category_id doit être un identifiant valide' },
        { status: 400 },
      );
    }
    if (requestedBracketType != null && !['single_elimination', 'double_elimination', 'round_robin'].includes(requestedBracketType)) {
      return NextResponse.json(
        { success: false, error: 'Ce format de tableau n’est pas pris en charge par le tirage officiel' },
        { status: 422 },
      );
    }
    if (requestedBracketType != null && !category_id) {
      return NextResponse.json(
        { success: false, error: 'Le format ne peut être forcé que pour une catégorie précise' },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Non authentifié' }, { status: 401 });
    }

    const { data: workflow, error: workflowError } = await supabase
      .from('competition_workflow_states')
      .select('phase')
      .eq('competition_id', competition_id)
      .maybeSingle();
    if (workflowError) {
      return NextResponse.json(
        { success: false, error: 'Impossible de vérifier la phase de la compétition' },
        { status: 500 },
      );
    }
    if (workflow?.phase !== 'draws') {
      return NextResponse.json(
        { success: false, error: 'La génération est autorisée uniquement pendant la phase des tirages au sort' },
        { status: 409 },
      );
    }

    const { count: kyorugiNotPassedCount, error: kyorugiWeighInError } = await supabase
      .from('athlete_competition_entries')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competition_id)
      .eq('admin_approval_status', 'approved')
      .ilike('competition_type', 'kyorugi')
      .or('weigh_in_status.is.null,weigh_in_status.neq.passed');
    if (kyorugiWeighInError) {
      return NextResponse.json(
        { success: false, error: 'Impossible de vérifier les pesées Kyorugi; le tirage est bloqué' },
        { status: 500 },
      );
    }
    if ((kyorugiNotPassedCount ?? 0) > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `${kyorugiNotPassedCount} inscription(s) Kyorugi approuvée(s) n’ont pas une pesée validée`,
        },
        { status: 422 },
      );
    }

    const { count: pendingPaymentCount, error: pendingPaymentError } = await supabase
      .from('competition_public_entries')
      .select('id', { count: 'exact', head: true })
      .eq('competition_id', competition_id)
      .eq('payment_status', 'pending_verification');
    if (pendingPaymentError) {
      return NextResponse.json(
        { success: false, error: 'Impossible de vérifier les paiements en attente; le tirage est bloqué' },
        { status: 500 },
      );
    }
    if ((pendingPaymentCount ?? 0) > 0) {
      return NextResponse.json(
        { success: false, error: `${pendingPaymentCount} inscription(s) attendent la validation du paiement` },
        { status: 422 },
      );
    }

    const { data: entries, error: entriesError } = await supabase
      .from('athlete_competition_entries')
      .select('id, athlete_id, category, category_id, category_name, competition_type, discipline')
      .eq('competition_id', competition_id)
      .eq('admin_approval_status', 'approved');

    if (entriesError) {
      return NextResponse.json(
        { success: false, error: `Impossible de lire les inscriptions approuvées : ${entriesError.message}` },
        { status: 500 },
      );
    }
    if (!entries?.length) {
      return NextResponse.json(
        { success: false, error: 'Aucune inscription approuvée trouvée pour cette compétition' },
        { status: 422 },
      );
    }

    const { data: categories, error: categoriesError } = await supabase
      .from('competition_categories')
      .select('id, name, comp_type, bracket_type, is_active, max_participants')
      .eq('competition_id', competition_id)
      .eq('is_active', true);

    if (categoriesError) {
      return NextResponse.json(
        { success: false, error: `Impossible de lire les catégories : ${categoriesError.message}` },
        { status: 500 },
      );
    }

    const {
      groups: resolvedGroups,
      errors: resolutionErrors,
    } = groupEntriesByCategory(entries, (categories ?? []) as CompetitionCategory[]);
    const errors: Array<{ category: string; error: string }> = [...resolutionErrors];

    if (category_id && !(categories ?? []).some(category => category.id === category_id)) {
      return NextResponse.json(
        { success: false, error: 'Catégorie active introuvable pour cette compétition' },
        { status: 404 },
      );
    }

    // competition_brackets has a unique key on competition_id + category_name.
    // Do not let same-named categories from different disciplines overwrite each other.
    const groupCountsByName = new Map<string, number>();
    for (const group of resolvedGroups) {
      groupCountsByName.set(
        group.category.name,
        (groupCountsByName.get(group.category.name) ?? 0) + 1,
      );
    }
    const duplicateNames = new Set(
      [...groupCountsByName].filter(([, count]) => count > 1).map(([name]) => name),
    );
    for (const name of duplicateNames) {
      errors.push({
        category: name,
        error: 'Plusieurs catégories portent ce nom; renommez-les avant de créer les tableaux',
      });
    }
    let groups = resolvedGroups.filter(group => !duplicateNames.has(group.category.name));
    if (category_id) {
      const targetCategory = (categories ?? []).find(category => category.id === category_id);
      groups = groups.filter(group => group.category.id === category_id);
      if (groups.length === 0) {
        const categoryError = errors.find(issue => issue.category === targetCategory?.name)?.error;
        return NextResponse.json(
          {
            success: false,
            error: categoryError ?? 'Aucune inscription approuvée dans cette catégorie',
            errors: errors.filter(issue => issue.category === targetCategory?.name),
          },
          { status: 422 },
        );
      }
    }

    const athleteIds = [...new Set(
      groups.flatMap(group => group.entries.map(entry => entry.athlete_id).filter(Boolean)),
    )];
    const { data: athleteProfiles, error: athletesError } = athleteIds.length
      ? await supabase
          .from('athletes')
          .select('id, name, club_id')
          .in('id', athleteIds)
      : { data: [], error: null };

    if (athletesError) {
      return NextResponse.json(
        { success: false, error: `Impossible de lire les profils des athlètes : ${athletesError.message}` },
        { status: 500 },
      );
    }

    const clubIds = [...new Set((athleteProfiles ?? []).map(athlete => athlete.club_id).filter(Boolean))];
    const { data: clubs, error: clubsError } = clubIds.length
      ? await supabase.from('clubs').select('id, name').in('id', clubIds)
      : { data: [], error: null };
    if (clubsError) {
      return NextResponse.json(
        { success: false, error: `Impossible de lire les clubs des athlètes : ${clubsError.message}` },
        { status: 500 },
      );
    }

    const clubMap = new Map((clubs ?? []).map(club => [club.id, club.name ?? '']));
    const athleteMap = new Map(
      (athleteProfiles ?? []).map(athlete => [
        athlete.id,
        { name: athlete.name?.trim() ?? '', club: clubMap.get(athlete.club_id) ?? '' },
      ]),
    );

    const { data: existingBrackets, error: existingError } = await supabase
      .from('competition_brackets')
      .select('id, category_name, bracket_data, publication_status, red_score, blue_score, winner_side')
      .eq('competition_id', competition_id);

    if (existingError) {
      return NextResponse.json(
        { success: false, error: `Impossible de vérifier les tableaux existants : ${existingError.message}` },
        { status: 500 },
      );
    }

    const existingByCategory = new Map(
      (existingBrackets ?? []).map(bracket => [bracket.category_name, bracket]),
    );
    const generated: Array<{ category_id: string; category: string; participants_count: number; bracket_type: string }> = [];
    const skipped: string[] = [];

    for (const { category, entries: categoryEntries } of groups) {
      const categoryName = category.name;
      const existing = existingByCategory.get(categoryName);

      if (
        existing?.bracket_data ||
        (existing?.publication_status != null && existing.publication_status !== 'draft') ||
        existing?.red_score != null ||
        existing?.blue_score != null ||
        existing?.winner_side != null
      ) {
        skipped.push(categoryName);
        continue;
      }

      const participants: Participant[] = [];
      let missingAthlete = false;
      for (const entry of categoryEntries) {
        const profile = athleteMap.get(entry.athlete_id);
        if (!profile?.name) {
          missingAthlete = true;
          break;
        }
        participants.push({
          id: entry.id,
          athlete_id: entry.athlete_id,
          name: profile.name,
          club: profile.club,
        });
      }

      if (missingAthlete) {
        errors.push({
          category: categoryName,
          error: 'Au moins un athlète approuvé n’a pas de profil nominatif lisible',
        });
        continue;
      }
      if (participants.length < 2) {
        errors.push({ category: categoryName, error: 'Moins de 2 athlètes approuvés' });
        continue;
      }
      if (category.max_participants && participants.length > category.max_participants) {
        errors.push({
          category: categoryName,
          error: `${participants.length} athlètes approuvés dépassent le maximum de ${category.max_participants}`,
        });
        continue;
      }

      const bracketType = (requestedBracketType || category.bracket_type || 'single_elimination') as BracketType;
      let bracketData;
      try {
        bracketData = generateBracketData(participants, bracketType);
      } catch (error) {
        errors.push({
          category: categoryName,
          error: error instanceof Error ? error.message : 'Format de tableau non pris en charge',
        });
        continue;
      }

      const payload = {
        competition_id,
        category_name: categoryName,
        bracket_type: bracketType,
        bracket_data: bracketData,
        participants_count: participants.length,
        is_generated: true,
        generated_at: new Date().toISOString(),
        generated_by: user.id,
        auto_seeded: true,
        seeded_from_phase: 'closed',
        publication_status: 'draft',
        notes: `Tirage Fisher–Yates depuis ${participants.length} inscriptions approuvées`,
      };

      const write = existing
        ? await (async () => {
            let update = supabase
              .from('competition_brackets')
              .update(payload)
              .eq('id', existing.id)
              .is('bracket_data', null)
              .is('red_score', null)
              .is('blue_score', null)
              .is('winner_side', null)
              .is('approval_request_id', null);
            update = existing.publication_status === 'draft'
              ? update.eq('publication_status', 'draft')
              : update.is('publication_status', null);
            return update.select('id').maybeSingle();
          })()
        : await supabase.from('competition_brackets').insert(payload).select('id').maybeSingle();
      if (write.error) {
        if (write.error.code === '23505') {
          skipped.push(categoryName);
          continue;
        }
        errors.push({ category: categoryName, error: write.error.message });
        continue;
      }
      if (!write.data) {
        skipped.push(categoryName);
        continue;
      }

      generated.push({
        category_id: category.id,
        category: categoryName,
        participants_count: participants.length,
        bracket_type: bracketType,
      });
    }

    // The workflow transition writes the lifecycle audit. Category-specific
    // draws are already attributable through generated_by/generated_at.
    if (!category_id) {
      await supabase.from('competition_workflow_audit_log').insert({
        competition_id,
        from_step: 'closed',
        to_step: 'draws',
        transitioned_by: user.id,
        transitioned_at: new Date().toISOString(),
        notes: `Auto-génération : ${generated.length} catégorie(s), ${skipped.length} déjà existante(s), ${errors.length} erreur(s)`,
        prerequisites_checked: {},
        metadata: {
          auto_seeded: true,
          generated_categories: generated.map(item => item.category),
          skipped_categories: skipped,
          error_categories: errors.map(item => item.category),
          user_email: user.email ?? '',
        },
      });
    }

    return NextResponse.json({
      success: true,
      generated,
      skipped,
      errors,
      message: `${generated.length} tableau(x) généré(s) depuis les inscriptions approuvées`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur interne du serveur';
    logger.error({ error: message }, 'Automatic bracket generation failed');
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// @ts-nocheck -- ported API route; input validation is performed before writes.
'use server';
import { NextRequest, NextResponse } from '../../../next-server';
import { createClient } from '../../../supabaseServer';
import { logger } from '../../../../lib/logger';
import {
  buildLegacyKyorugiCategory,
  generateBracketData,
  groupEntriesByCategory,
  planScheduledKyorugiMatches,
  resolveLegacyKyorugiCategoryId,
  type BracketType,
  type CompetitionCategory,
  type ExistingKyorugiMatch,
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
      .select('id, name, comp_type, bracket_type, is_active, max_participants, gender, age_group, weight_min, weight_max')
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
      .select('id, category_name, bracket_type, bracket_data, publication_status, red_score, blue_score, winner_side')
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
    const isKyorugiGroup = (group: { category: CompetitionCategory; entries: Array<{ competition_type?: string | null; discipline?: string | null }> }) => {
      const normalizeDiscipline = (value: string | null | undefined) => (value ?? '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
      return normalizeDiscipline(group.category.comp_type) === 'kyorugi' ||
        group.entries.some(entry =>
          normalizeDiscipline(entry.discipline || entry.competition_type) === 'kyorugi',
        );
    };
    const kyorugiGroups = groups.filter(isKyorugiGroup);
    let legacyKyorugiCategories: Array<{ id: string; name: string }> = [];
    let existingKyorugiMatches: ExistingKyorugiMatch[] = [];
    let nextKyorugiMatchNumber = 1;

    if (kyorugiGroups.length > 0) {
      const [legacyCategoriesResult, existingMatchesResult] = await Promise.all([
        supabase
          .from('kyorugi_categories')
          .select('id, name')
          .eq('competition_id', competition_id),
        supabase
          .from('kyorugi_matches')
          .select('id, category_id, round_name, match_number, red_athlete_id, blue_athlete_id, red_score, blue_score, winner_side, win_method, match_status')
          .eq('competition_id', competition_id),
      ]);
      if (legacyCategoriesResult.error || existingMatchesResult.error) {
        return NextResponse.json(
          {
            success: false,
            error: `Impossible de préparer les combats Kyorugi : ${
              legacyCategoriesResult.error?.message ?? existingMatchesResult.error?.message
            }`,
          },
          { status: 500 },
        );
      }
      legacyKyorugiCategories = legacyCategoriesResult.data ?? [];
      existingKyorugiMatches = (existingMatchesResult.data ?? []) as ExistingKyorugiMatch[];
      nextKyorugiMatchNumber = Math.max(
        0,
        ...existingKyorugiMatches.map(match => Number(match.match_number) || 0),
      ) + 1;
    }

    let matchesCreated = 0;
    let matchesReused = 0;

    for (const { category, entries: categoryEntries } of groups) {
      const categoryName = category.name;
      const existing = existingByCategory.get(categoryName);
      const protectedExistingBracket =
        (existing?.publication_status != null && existing.publication_status !== 'draft') ||
        existing?.red_score != null ||
        existing?.blue_score != null ||
        existing?.winner_side != null;
      let bracketData = existing?.bracket_data ?? null;
      let bracketId = existing?.id ?? null;
      let bracketType = (existing?.bracket_type || requestedBracketType || category.bracket_type || 'single_elimination') as BracketType;

      if (bracketData && (!Array.isArray(bracketData.rounds) || !Array.isArray(bracketData.participants))) {
        errors.push({ category: categoryName, error: 'Le tableau existant ne contient pas une structure exploitable' });
        continue;
      }
      if (bracketData) {
        bracketType = bracketData.bracket_type || bracketType;
        skipped.push(categoryName);
      } else if (protectedExistingBracket) {
        skipped.push(categoryName);
        continue;
      } else {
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

        bracketType = (requestedBracketType || category.bracket_type || 'single_elimination') as BracketType;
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
        if (write.error && write.error.code !== '23505') {
          errors.push({ category: categoryName, error: write.error.message });
          continue;
        }
        if (write.data?.id) {
          bracketId = write.data.id;
          generated.push({
            category_id: category.id,
            category: categoryName,
            participants_count: participants.length,
            bracket_type: bracketType,
          });
        } else if (write.error?.code === '23505' || !write.error) {
          const { data: latestBracket, error: latestBracketError } = await supabase
            .from('competition_brackets')
            .select('id, bracket_type, bracket_data')
            .eq('competition_id', competition_id)
            .eq('category_name', categoryName)
            .maybeSingle();
          if (latestBracketError || !latestBracket?.bracket_data) {
            skipped.push(categoryName);
            if (latestBracketError) {
              errors.push({ category: categoryName, error: `Impossible de relire le tableau créé en parallèle : ${latestBracketError.message}` });
            }
            continue;
          }
          bracketData = latestBracket.bracket_data;
          bracketId = latestBracket.id;
          bracketType = latestBracket.bracket_type || bracketType;
          skipped.push(categoryName);
        } else {
          skipped.push(categoryName);
          continue;
        }
      }

      if (!isKyorugiGroup({ category, entries: categoryEntries })) continue;
      if (!bracketData || !bracketId) {
        errors.push({ category: categoryName, error: 'Le tableau ne peut pas être rattaché à des combats Kyorugi' });
        continue;
      }

      if (!legacyKyorugiCategories.some(item =>
        resolveLegacyKyorugiCategoryId(categoryName, [item]).categoryId,
      )) {
        const mirror = buildLegacyKyorugiCategory(competition_id, category);
        const { error: mirrorError } = await supabase
          .from('kyorugi_categories')
          .upsert(mirror, { onConflict: 'id', ignoreDuplicates: true });
        if (mirrorError) {
          errors.push({ category: categoryName, error: `Impossible de créer la catégorie Kyorugi : ${mirrorError.message}` });
          continue;
        }
        legacyKyorugiCategories.push({ id: mirror.id, name: mirror.name });
      }
      const legacyCategory = resolveLegacyKyorugiCategoryId(categoryName, legacyKyorugiCategories);
      if (!legacyCategory.categoryId) {
        errors.push({ category: categoryName, error: legacyCategory.error ?? 'Catégorie Kyorugi introuvable' });
        continue;
      }

      const plan = planScheduledKyorugiMatches(
        bracketData,
        competition_id,
        legacyCategory.categoryId,
        existingKyorugiMatches,
        nextKyorugiMatchNumber,
      );
      matchesReused += plan.reused;
      if (plan.errors.length > 0) {
        errors.push({ category: categoryName, error: plan.errors.join(' ; ') });
        continue;
      }
      if (plan.matches.length === 0) continue;

      const rowsToInsert = plan.matches.map(({ bracket_match_id: _bracketMatchId, ...row }) => row);
      const { data: insertedMatches, error: matchWriteError } = await supabase
        .from('kyorugi_matches')
        .upsert(rowsToInsert, { onConflict: 'id', ignoreDuplicates: true })
        .select('id');
      if (matchWriteError) {
        errors.push({ category: categoryName, error: `Impossible d’enregistrer les combats planifiés : ${matchWriteError.message}` });
        continue;
      }

      const plannedIds = plan.matches.map(match => match.id);
      const { data: persistedMatches, error: persistedReadError } = await supabase
        .from('kyorugi_matches')
        .select('id, category_id, round_name, red_athlete_id, blue_athlete_id')
        .eq('competition_id', competition_id)
        .in('id', plannedIds);
      const persistedById = new Map((persistedMatches ?? []).map(match => [match.id, match]));
      const mismatch = plan.matches.find(match => {
        const persisted = persistedById.get(match.id);
        return !persisted ||
          persisted.category_id !== match.category_id ||
          persisted.round_name !== match.round_name ||
          persisted.red_athlete_id !== match.red_athlete_id ||
          persisted.blue_athlete_id !== match.blue_athlete_id;
      });
      if (persistedReadError || mismatch) {
        errors.push({
          category: categoryName,
          error: persistedReadError
            ? `Impossible de confirmer les combats enregistrés : ${persistedReadError.message}`
            : `Le combat ${mismatch?.bracket_match_id} a été enregistré avec des données différentes; aucune donnée existante n’a été remplacée`,
        });
        continue;
      }

      matchesCreated += insertedMatches?.length ?? 0;
      matchesReused += plan.matches.length - (insertedMatches?.length ?? 0);
      nextKyorugiMatchNumber = plan.nextMatchNumber;
      existingKyorugiMatches = [...existingKyorugiMatches, ...plan.matches];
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
        notes: `Auto-génération : ${generated.length} catégorie(s), ${matchesCreated} combat(s) créé(s), ${skipped.length} catégorie(s) déjà existante(s), ${errors.length} erreur(s)`,
        prerequisites_checked: {},
        metadata: {
          auto_seeded: true,
          generated_categories: generated.map(item => item.category),
          created_kyorugi_matches: matchesCreated,
          reused_kyorugi_matches: matchesReused,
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
      matches_created: matchesCreated,
      matches_reused: matchesReused,
      message: `${generated.length} tableau(x) généré(s), ${matchesCreated} combat(s) Kyorugi créé(s) et ${matchesReused} réutilisé(s)`,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erreur interne du serveur';
    logger.error({ error: message }, 'Automatic bracket generation failed');
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

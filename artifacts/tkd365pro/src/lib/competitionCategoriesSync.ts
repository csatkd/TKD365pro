import type { SupabaseClient } from '@supabase/supabase-js';

export interface CategoryWritePayload {
  competition_id: string;
  name: string;
  comp_type: 'Kyorugi' | 'Poomsae' | 'Casse';
  gender: 'H' | 'F' | 'Mixte';
  age_group: string;
  weight_class?: string | null;
  bracket_type?: string | null;
  max_participants: number;
  is_active: boolean;
  sort_order: number;
  created_by: string | null;
}

export interface CategorySyncItem {
  localId: string;
  row: CategoryWritePayload;
}

export interface CategorySyncResult {
  persistedIdByLocalId: Map<string, string>;
}

/**
 * Synchronizes a competition's categories without deleting existing rows first.
 * Existing categories are updated in place (preserving UUIDs and FK links),
 * new categories are inserted, and removed categories are deleted only after
 * every update and insert succeeds.
 */
export async function syncCompetitionCategoriesNonDestructive(
  supabase: SupabaseClient,
  competitionId: string,
  items: CategorySyncItem[],
): Promise<CategorySyncResult> {
  const persistedIdByLocalId = new Map<string, string>();

  // Never wipe saved categories when an incomplete draft has none in memory.
  if (items.length === 0) {
    return { persistedIdByLocalId };
  }

  const { data: existingRows, error: fetchError } = await supabase
    .from('competition_categories')
    .select('*')
    .eq('competition_id', competitionId);

  if (fetchError) {
    throw new Error(`Impossible de charger les catégories existantes : ${fetchError.message}`);
  }

  const existingById = new Map<string, Record<string, unknown>>(
    ((existingRows ?? []) as Array<Record<string, unknown> & { id: string }>)
      .map(row => [row.id, row]),
  );
  const existingIds = new Set(existingById.keys());
  const keptIds = new Set<string>();
  const toUpdate: Array<{ id: string; localId: string; row: CategoryWritePayload }> = [];
  const toInsert: Array<{ localId: string; row: CategoryWritePayload }> = [];

  for (const item of items) {
    if (existingIds.has(item.localId)) {
      keptIds.add(item.localId);
      toUpdate.push({ id: item.localId, localId: item.localId, row: item.row });
    } else {
      toInsert.push(item);
    }
  }

  // 1. Insert new categories first — existing rows stay untouched if this fails.
  const insertedIds: string[] = [];
  if (toInsert.length > 0) {
    const { data: insertedRows, error: insertError } = await supabase
      .from('competition_categories')
      .insert(toInsert.map(item => item.row))
      .select('id');

    if (insertError) {
      throw new Error(`Impossible d'enregistrer les nouvelles catégories : ${insertError.message}`);
    }

    const insertedList = (insertedRows ?? []) as Array<{ id: string }>;
    if (insertedList.length !== toInsert.length) {
      throw new Error('Certaines nouvelles catégories n’ont pas retourné d’identifiant après insertion.');
    }

    toInsert.forEach((item, index) => {
      const persistedId = insertedList[index].id;
      insertedIds.push(persistedId);
      persistedIdByLocalId.set(item.localId, persistedId);
      keptIds.add(persistedId);
    });
  }

  // 2. Update existing categories in place to preserve their UUIDs. If any
  // write fails, restore already-updated rows and remove this attempt's inserts.
  const updatedRows: Array<{ id: string; previous: Record<string, unknown> }> = [];
  const rollbackChanges = async (deletedIds: string[] = []): Promise<string[]> => {
    const recoveryErrors: string[] = [];
    if (deletedIds.length > 0) {
      const deletedBeforeImages = deletedIds
        .map(id => existingById.get(id))
        .filter((row): row is Record<string, unknown> => !!row);
      const { data, error } = await supabase
        .from('competition_categories')
        .insert(deletedBeforeImages)
        .select('id');
      if (error) recoveryErrors.push(`restauration des catégories supprimées : ${error.message}`);
      else if ((data ?? []).length !== deletedBeforeImages.length) {
        recoveryErrors.push('restauration des catégories supprimées : confirmation incomplète');
      }
    }
    for (const completed of [...updatedRows].reverse()) {
      const { data, error } = await supabase
        .from('competition_categories')
        .update(completed.previous)
        .eq('id', completed.id)
        .eq('competition_id', competitionId)
        .select('id')
        .maybeSingle();
      if (error) recoveryErrors.push(`restauration ${completed.id} : ${error.message}`);
      else if (!data) recoveryErrors.push(`restauration ${completed.id} : aucune ligne restaurée`);
    }
    if (insertedIds.length > 0) {
      const { data, error } = await supabase
        .from('competition_categories')
        .delete()
        .eq('competition_id', competitionId)
        .in('id', insertedIds)
        .select('id');
      if (error) recoveryErrors.push(`suppression des nouvelles catégories : ${error.message}`);
      else if ((data ?? []).length !== insertedIds.length) {
        recoveryErrors.push('suppression des nouvelles catégories : confirmation incomplète');
      }
    }
    return recoveryErrors;
  };

  for (const item of toUpdate) {
    const { data: updatedRow, error: updateError } = await supabase
      .from('competition_categories')
      .update(item.row)
      .eq('id', item.id)
      .eq('competition_id', competitionId)
      .select('id')
      .maybeSingle();

    if (updateError || !updatedRow) {
      const recoveryErrors = await rollbackChanges();
      const reason = updateError?.message ?? 'aucune ligne mise à jour';
      const recovery = recoveryErrors.length > 0
        ? ` Récupération incomplète : ${recoveryErrors.join(' ; ')}.`
        : ' Les catégories précédentes ont été restaurées.';
      throw new Error(`Impossible de mettre à jour la catégorie « ${item.row.name} » : ${reason}.${recovery}`);
    }
    const previous = existingById.get(item.id);
    if (previous) {
      updatedRows.push({
        id: item.id,
        previous: Object.fromEntries(Object.keys(item.row).map(key => [key, previous[key]])),
      });
    }
    persistedIdByLocalId.set(item.localId, item.id);
  }

  // 3. Delete only categories explicitly removed, after all writes succeeded.
  const removedIds = Array.from(existingIds).filter(id => !keptIds.has(id));
  if (removedIds.length > 0) {
    const { data: deletedRows, error: deleteError } = await supabase
      .from('competition_categories')
      .delete()
      .eq('competition_id', competitionId)
      .in('id', removedIds)
      .select('id');

    if (deleteError) {
      const recoveryErrors = await rollbackChanges();
      const recovery = recoveryErrors.length > 0
        ? ` Récupération incomplète : ${recoveryErrors.join(' ; ')}.`
        : ' Les catégories précédentes ont été restaurées.';
      throw new Error(`Impossible de retirer les anciennes catégories supprimées : ${deleteError.message}.${recovery}`);
    }
    if ((deletedRows ?? []).length !== removedIds.length) {
      const recoveryErrors = await rollbackChanges((deletedRows ?? []).map((row: { id: string }) => row.id));
      const recovery = recoveryErrors.length > 0
        ? ` Récupération incomplète : ${recoveryErrors.join(' ; ')}.`
        : ' Les catégories précédentes ont été restaurées.';
      throw new Error(`Impossible de confirmer le retrait de toutes les catégories supprimées.${recovery}`);
    }
  }

  return { persistedIdByLocalId };
}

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
    .select('id')
    .eq('competition_id', competitionId);

  if (fetchError) {
    throw new Error(`Impossible de charger les catégories existantes : ${fetchError.message}`);
  }

  const existingIds = new Set<string>((existingRows ?? []).map((r: { id: string }) => r.id));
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
      persistedIdByLocalId.set(item.localId, persistedId);
      keptIds.add(persistedId);
    });
  }

  // 2. Update existing categories in place to preserve their UUIDs.
  for (const item of toUpdate) {
    const { error: updateError } = await supabase
      .from('competition_categories')
      .update(item.row)
      .eq('id', item.id)
      .eq('competition_id', competitionId);

    if (updateError) {
      throw new Error(`Impossible de mettre à jour la catégorie « ${item.row.name} » : ${updateError.message}`);
    }
    persistedIdByLocalId.set(item.localId, item.id);
  }

  // 3. Delete only categories explicitly removed, after all writes succeeded.
  const removedIds = Array.from(existingIds).filter(id => !keptIds.has(id));
  if (removedIds.length > 0) {
    const { error: deleteError } = await supabase
      .from('competition_categories')
      .delete()
      .eq('competition_id', competitionId)
      .in('id', removedIds);

    if (deleteError) {
      throw new Error(`Impossible de retirer les anciennes catégories supprimées : ${deleteError.message}`);
    }
  }

  return { persistedIdByLocalId };
}

import { generateBracketData, seedParticipants } from '@workspace/api-zod';

export { generateBracketData, seedParticipants };
export type {
  BracketData,
  BracketMatch,
  BracketSide,
  BracketType,
  Participant,
  Round,
} from '@workspace/api-zod';
import type { BracketType, Participant } from '@workspace/api-zod';

export interface ApprovedEntry {
  id: string;
  athlete_id: string | null;
  category?: string | null;
  category_id?: string | null;
  category_name?: string | null;
  competition_type?: string | null;
  discipline?: string | null;
}

export interface CompetitionCategory {
  id: string;
  name: string;
  comp_type: string | null;
  bracket_type: string | null;
  is_active: boolean;
  max_participants?: number | null;
}

export interface ResolvedCategoryGroup {
  category: CompetitionCategory;
  entries: ApprovedEntry[];
}

export interface CategoryResolutionError {
  category: string;
  error: string;
}

function normalize(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function entryDiscipline(entry: ApprovedEntry): string {
  return normalize(entry.discipline || entry.competition_type);
}

/**
 * Resolve registrations to active category records. Never merge entries that
 * have no category into a shared "Sans catégorie" bracket.
 */
export function groupEntriesByCategory(
  entries: ApprovedEntry[],
  categories: CompetitionCategory[],
): { groups: ResolvedCategoryGroup[]; errors: CategoryResolutionError[] } {
  const activeCategories = categories.filter(category => category.is_active);
  const byId = new Map(activeCategories.map(category => [category.id, category]));
  const byName = new Map<string, CompetitionCategory[]>();
  for (const category of activeCategories) {
    const key = normalize(category.name);
    byName.set(key, [...(byName.get(key) ?? []), category]);
  }

  const groups = new Map<string, ResolvedCategoryGroup>();
  const errors: CategoryResolutionError[] = [];
  const invalidCategoryIds = new Set<string>();
  const athleteIdsByCategory = new Map<string, Set<string>>();

  for (const entry of entries) {
    const label = entry.category_name?.trim() || entry.category?.trim() || 'Catégorie absente';
    let category = entry.category_id ? byId.get(entry.category_id) : undefined;
    if (entry.category_id && !category) {
      errors.push({ category: label, error: 'La catégorie liée est inactive ou introuvable' });
      continue;
    }

    if (!category) {
      const discipline = entryDiscipline(entry);
      let resolved: CompetitionCategory | undefined;
      let ambiguous = false;
      for (const rawName of [entry.category_name, entry.category]) {
        if (!rawName?.trim()) continue;
        let candidates = byName.get(normalize(rawName)) ?? [];
        if (discipline) {
          const disciplineMatches = candidates.filter(
            candidate => normalize(candidate.comp_type) === discipline,
          );
          if (disciplineMatches.length > 0) candidates = disciplineMatches;
        }
        if (candidates.length === 1) {
          resolved = candidates[0];
          break;
        }
        if (candidates.length > 1) {
          ambiguous = true;
          break;
        }
      }

      if (!resolved) {
        errors.push({
          category: label,
          error: ambiguous
            ? 'Le nom correspond à plusieurs catégories; une catégorie_id est nécessaire'
            : 'Aucune catégorie active ne correspond à cette inscription',
        });
        continue;
      }
      category = resolved;
    }

    const discipline = entryDiscipline(entry);
    if (discipline && normalize(category.comp_type) && normalize(category.comp_type) !== discipline) {
      invalidCategoryIds.add(category.id);
      errors.push({
        category: category.name,
        error: `La discipline de l’inscription (${entry.discipline || entry.competition_type}) ne correspond pas à la catégorie (${category.comp_type})`,
      });
      continue;
    }

    if (!entry.athlete_id) {
      invalidCategoryIds.add(category.id);
      errors.push({ category: category.name, error: 'Inscription approuvée sans athlète associé' });
      continue;
    }

    const athleteIds = athleteIdsByCategory.get(category.id) ?? new Set<string>();
    if (athleteIds.has(entry.athlete_id)) {
      invalidCategoryIds.add(category.id);
      errors.push({
        category: category.name,
        error: 'Un même athlète apparaît plusieurs fois dans les inscriptions approuvées',
      });
      continue;
    }
    athleteIds.add(entry.athlete_id);
    athleteIdsByCategory.set(category.id, athleteIds);

    const group = groups.get(category.id) ?? { category, entries: [] };
    group.entries.push(entry);
    groups.set(category.id, group);
  }

  return {
    groups: [...groups.values()].filter(group => !invalidCategoryIds.has(group.category.id)),
    errors,
  };
}


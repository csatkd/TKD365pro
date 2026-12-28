// @ts-nocheck -- ported as-is from the original Next.js app (which built with ignoreBuildErrors)
import { NextRequest, NextResponse } from '../../../next-server';
import { isNonNegativeInt } from '../../../validation';
import { hasOnlyKeys, isBoundedString, isFiniteNumberInRange, isPlainObject, isUuid } from '../../../strict-input';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface KyorugiResultPayload {
  discipline: 'kyorugi';
  match_id: string;
  red_score: number;
  blue_score: number;
  red_penalties: number;
  blue_penalties: number;
  winner_side: 'red' | 'blue' | null;
  win_method: string;
  match_status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}

export interface PoomsaeResultPayload {
  discipline: 'poomsae';
  entry_id: string;
  score_1: number;
  score_2: number;
  score_3: number;
}

export interface CasseResultPayload {
  discipline: 'casse';
  entry_id: string;
  score: number;
  technique?: string;
}

type ResultPayload = KyorugiResultPayload | PoomsaeResultPayload | CasseResultPayload;

// ─── Validation helpers ───────────────────────────────────────────────────────

const VALID_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'];
const VALID_WIN_METHODS = ['Points', 'RSC', 'KO', 'Disqualification', 'Forfait', ''];
const MAX_SCORE = 999;
const MAX_PENALTIES = 20;
const MAX_POOMSAE_SCORE = 10;
const MIN_POOMSAE_SCORE = 0;
const MAX_CASSE_SCORE = 10;
const MIN_CASSE_SCORE = 0;

const RESULT_KEYS = {
  kyorugi: ['discipline', 'match_id', 'red_score', 'blue_score', 'red_penalties', 'blue_penalties', 'winner_side', 'win_method', 'match_status'],
  poomsae: ['discipline', 'entry_id', 'score_1', 'score_2', 'score_3'],
  casse: ['discipline', 'entry_id', 'score', 'technique'],
} as const;

function validateResultShape(body: unknown): { error?: string; discipline?: ResultPayload['discipline'] } {
  if (!isPlainObject(body)) return { error: 'Données manquantes' };
  const discipline = body.discipline;
  if (discipline !== 'kyorugi' && discipline !== 'poomsae' && discipline !== 'casse') {
    return { error: 'Discipline invalide (kyorugi | poomsae | casse)' };
  }
  if (!hasOnlyKeys(body, RESULT_KEYS[discipline])) return { error: 'Le corps contient des champs inconnus' };
  if (discipline === 'kyorugi') {
    if (!isUuid(body.match_id)) return { error: 'L’identifiant du match doit être un UUID valide' };
    if (!isFiniteNumberInRange(body.red_score, 0, MAX_SCORE) || !isFiniteNumberInRange(body.blue_score, 0, MAX_SCORE)
      || !isFiniteNumberInRange(body.red_penalties, 0, MAX_PENALTIES) || !isFiniteNumberInRange(body.blue_penalties, 0, MAX_PENALTIES)) {
      return { error: 'Les scores et pénalités doivent être des nombres finis dans les limites autorisées' };
    }
    if (body.winner_side !== null && body.winner_side !== 'red' && body.winner_side !== 'blue') return { error: 'winner_side invalide' };
    if (typeof body.win_method !== 'string' || !VALID_WIN_METHODS.includes(body.win_method)) return { error: 'win_method invalide' };
    if (typeof body.match_status !== 'string' || !VALID_STATUSES.includes(body.match_status)) return { error: 'match_status invalide' };
  } else if (!isUuid(body.entry_id)) {
    return { error: 'L’identifiant de l’entrée doit être un UUID valide' };
  } else if (discipline === 'poomsae') {
    if (![body.score_1, body.score_2, body.score_3].every((score) => isFiniteNumberInRange(score, MIN_POOMSAE_SCORE, MAX_POOMSAE_SCORE))) {
      return { error: 'Les scores Poomsae doivent être des nombres finis entre 0 et 10' };
    }
  } else {
    if (!isFiniteNumberInRange(body.score, MIN_CASSE_SCORE, MAX_CASSE_SCORE)) return { error: 'Le score doit être un nombre fini entre 0 et 10' };
    if (body.technique !== undefined && !isBoundedString(body.technique, 100)) return { error: 'La technique ne peut pas dépasser 100 caractères' };
  }
  return { discipline };
}

function validateKyorugiResult(data: KyorugiResultPayload): Record<string, string> {
  let errors: Record<string, string> = {};

  if (!data.match_id?.trim()) {
    errors.match_id = 'L\'identifiant du match est obligatoire';
  }

  if (!isNonNegativeInt(data.red_score)) {
    errors.red_score = 'Le score rouge doit être un entier positif ou nul';
  } else if (data.red_score > MAX_SCORE) {
    errors.red_score = `Le score rouge ne peut pas dépasser ${MAX_SCORE}`;
  }

  if (!isNonNegativeInt(data.blue_score)) {
    errors.blue_score = 'Le score bleu doit être un entier positif ou nul';
  } else if (data.blue_score > MAX_SCORE) {
    errors.blue_score = `Le score bleu ne peut pas dépasser ${MAX_SCORE}`;
  }

  if (!isNonNegativeInt(data.red_penalties)) {
    errors.red_penalties = 'Les gamjeom rouges doivent être un entier positif ou nul';
  } else if (data.red_penalties > MAX_PENALTIES) {
    errors.red_penalties = `Les gamjeom rouges ne peuvent pas dépasser ${MAX_PENALTIES}`;
  }

  if (!isNonNegativeInt(data.blue_penalties)) {
    errors.blue_penalties = 'Les gamjeom bleus doivent être un entier positif ou nul';
  } else if (data.blue_penalties > MAX_PENALTIES) {
    errors.blue_penalties = `Les gamjeom bleus ne peuvent pas dépasser ${MAX_PENALTIES}`;
  }

  if (!VALID_STATUSES.includes(data.match_status)) {
    errors.match_status = 'Statut de match invalide';
  }

  // Winner consistency checks
  if (data.match_status === 'completed') {
    if (!data.winner_side) {
      errors.winner_side = 'Un vainqueur doit être désigné pour un match terminé';
    }
    if (!data.win_method) {
      errors.win_method = 'La méthode de victoire est obligatoire pour un match terminé';
    }
  }

  if (data.win_method && !VALID_WIN_METHODS.includes(data.win_method)) {
    errors.win_method = 'Méthode de victoire invalide';
  }

  if (data.winner_side && !['red', 'blue'].includes(data.winner_side)) {
    errors.winner_side = 'Le vainqueur doit être "rouge" ou "bleu"';
  }

  // Score integrity: winner must have higher effective score (score - penalties*deduction)
  // In Taekwondo, each gamjeom gives 1 point to the opponent
  if (data.match_status === 'completed' && data.winner_side) {
    const redEffective = data.red_score + data.blue_penalties;
    const blueEffective = data.blue_score + data.red_penalties;
    const isRSC_KO = ['RSC', 'KO', 'Disqualification', 'Forfait'].includes(data.win_method);

    if (!isRSC_KO) {
      if (data.winner_side === 'red' && redEffective < blueEffective) {
        errors.winner_side = 'Incohérence : le score effectif du rouge est inférieur au bleu';
      }
      if (data.winner_side === 'blue' && blueEffective < redEffective) {
        errors.winner_side = 'Incohérence : le score effectif du bleu est inférieur au rouge';
      }
    }
  }

  return errors;
}

function validatePoomsaeResult(data: PoomsaeResultPayload): Record<string, string> {
  let errors: Record<string, string> = {};

  if (!data.entry_id?.trim()) {
    errors.entry_id = 'L\'identifiant de l\'entrée est obligatoire';
  }

  const scores = [
    { key: 'score_1', value: data.score_1, label: 'Score juge 1' },
    { key: 'score_2', value: data.score_2, label: 'Score juge 2' },
    { key: 'score_3', value: data.score_3, label: 'Score juge 3' },
  ];

  for (const { key, value, label } of scores) {
    if (value === undefined || value === null || isNaN(value)) {
      errors[key] = `${label} est obligatoire`;
    } else if (value < MIN_POOMSAE_SCORE || value > MAX_POOMSAE_SCORE) {
      errors[key] = `${label} doit être compris entre ${MIN_POOMSAE_SCORE} et ${MAX_POOMSAE_SCORE}`;
    } else if (!Number.isFinite(value)) {
      errors[key] = `${label} doit être un nombre valide`;
    }
  }

  // Outlier check: no single score should deviate more than 2 points from the average of the other two
  if (!errors.score_1 && !errors.score_2 && !errors.score_3) {
    const avg = (data.score_1 + data.score_2 + data.score_3) / 3;
    const maxDeviation = 2.0;
    if (Math.abs(data.score_1 - avg) > maxDeviation) {
      errors.score_1 = 'Score juge 1 trop éloigné des autres scores (écart > 2 pts)';
    }
    if (Math.abs(data.score_2 - avg) > maxDeviation) {
      errors.score_2 = 'Score juge 2 trop éloigné des autres scores (écart > 2 pts)';
    }
    if (Math.abs(data.score_3 - avg) > maxDeviation) {
      errors.score_3 = 'Score juge 3 trop éloigné des autres scores (écart > 2 pts)';
    }
  }

  return errors;
}

function validateCasseResult(data: CasseResultPayload): Record<string, string> {
  let errors: Record<string, string> = {};

  if (!data.entry_id?.trim()) {
    errors.entry_id = 'L\'identifiant de l\'entrée est obligatoire';
  }

  if (data.score === undefined || data.score === null || isNaN(data.score)) {
    errors.score = 'Le score est obligatoire';
  } else if (data.score < MIN_CASSE_SCORE || data.score > MAX_CASSE_SCORE) {
    errors.score = `Le score doit être compris entre ${MIN_CASSE_SCORE} et ${MAX_CASSE_SCORE}`;
  } else if (!Number.isFinite(data.score)) {
    errors.score = 'Le score doit être un nombre valide';
  }

  if (data.technique && data.technique.trim().length > 100) {
    errors.technique = 'La technique ne peut pas dépasser 100 caractères';
  }

  return errors;
}

// ─── Route handler ────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  let body: ResultPayload;

  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { valid: false, errors: { _root: 'Corps de requête JSON invalide' } },
      { status: 400 },
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { valid: false, errors: { _root: 'Données manquantes' } },
      { status: 400 },
    );
  }

  const shape = validateResultShape(body);
  if (shape.error) {
    return NextResponse.json(
      { valid: false, errors: { _root: shape.error } },
      { status: 400 },
    );
  }
  const discipline = shape.discipline!;

  let errors: Record<string, string> = {};

  if (discipline === 'kyorugi') {
    errors = validateKyorugiResult(body as KyorugiResultPayload);
  } else if (discipline === 'poomsae') {
    errors = validatePoomsaeResult(body as PoomsaeResultPayload);
  } else if (discipline === 'casse') {
    errors = validateCasseResult(body as CasseResultPayload);
  }

  const valid = Object.keys(errors).length === 0;

  return NextResponse.json({ valid, errors }, { status: valid ? 200 : 422 });
}

// Validation des données officielles saisies dans Paramètres Fédération.

export type FeeRow = { label: string; amount: number };
export type CommuneRow = { commune: string; region: string };
export type Parsed<T> = { rows: T[]; errors: string[] };

const key = (value: string) => value.trim().toLocaleLowerCase('fr');

/** Montants en FCFA entiers ; les lignes entièrement vides sont ignorées. */
export function parseFees(drafts: { label: string; amount: string }[]): Parsed<FeeRow> {
  const rows: FeeRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  drafts.forEach((draft, index) => {
    const label = draft.label.trim();
    const amount = draft.amount.replace(/\s/g, '');
    if (!label && !amount) return;
    const line = `Ligne ${index + 1}`;
    if (!label) errors.push(`${line} : l’intitulé est requis.`);
    else if (seen.has(key(label))) errors.push(`${line} : « ${label} » figure déjà dans la liste.`);
    else if (!/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount))) {
      errors.push(`${line} : indiquez un montant entier en FCFA.`);
    } else rows.push({ label, amount: Number(amount) });
    seen.add(key(label));
  });
  return { rows, errors };
}

/** Une commune par ligne : « commune;région » (ou deux colonnes copiées d’un tableur). */
export function parseCommunes(text: string): Parsed<CommuneRow> {
  const rows: CommuneRow[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, index) => {
    if (!raw.trim()) return;
    const parts = raw.split(/[;\t]/).map((part) => part.trim());
    const [commune, region] = parts;
    if (index === 0 && key(commune) === 'commune') return;
    const line = `Ligne ${index + 1}`;
    if (parts.length !== 2 || !commune || !region) {
      errors.push(`${line} : format attendu « commune;région ».`);
    } else if (seen.has(key(commune))) {
      errors.push(`${line} : la commune « ${commune} » figure déjà dans la liste.`);
    } else {
      seen.add(key(commune));
      rows.push({ commune, region });
    }
  });
  return { rows, errors };
}

/**
 * Vérifie que les requêtes Supabase écrites dans le front correspondent au
 * schéma réel de la base.
 *
 * Pour chaque chaîne `supabase.from('<table>')...` trouvée dans
 * artifacts/tkd365pro/src, le script reconstruit une requête REST GET
 * (`limit=0`) avec : le `select`, les colonnes et valeurs littérales statiques
 * écrites par insert/update/upsert (sondées en `eq.<val>`), les filtres
 * (eq, in, ilike, or, …) et les tris. PostgREST renvoie une erreur si une
 * table, une colonne, une relation, une valeur d'enum ou un type (UUID, entier…)
 * ne correspond pas au schéma. Aucune ligne n'est lue ni modifiée.
 *
 * Usage : pnpm --filter @workspace/scripts run check:supabase-queries
 * Env    : SUPABASE_URL (ou VITE_SUPABASE_URL), SUPABASE_ANON_KEY (ou VITE_SUPABASE_ANON_KEY)
 * Sortie : liste « fichier:ligne table code message ».
 *
 * Erreurs connues : scripts/supabase-query-baseline.json liste les erreurs déjà
 * connues (corrections SQL en attente ou refus 42501 attendus lorsque le contrôle
 * anonyme sonde des journaux réservés au staff fédéral, les écritures de profils
 * WT réservées aux comptes authentifiés, les tables de badges club
 * réservées aux utilisateurs authentifiés et filtrées par club, ou le répertoire
 * confidentiel des partenaires fédéraux et les dossiers sponsors d’événement,
 * réservés aux comptes fédéraux actifs, aux super-administrateurs et au groupe
 * responsable de l’événement). Elles sont affichées
 * mais ne font pas échouer le contrôle ; seule une NOUVELLE erreur donne le code
 * de sortie 1. Ne pas accorder l'accès anonyme pour faire disparaître un refus
 * d'accès intentionnel pour faire disparaître un refus intentionnel.
 * Les dépassements de délai 57014 sont inconclusifs : les sondes remplacent les
 * filtres dynamiques par `is.null` et ne lisent aucune ligne. Ils ne sont donc pas
 * comparés au baseline ni enregistrés comme des erreurs de schéma.
 * Les lignes ne
 * font pas partie de la clé (fichier + table + code + message), pour que déplacer
 * du code ne casse pas la comparaison.
 *   --update-baseline : réécrit la liste avec les erreurs actuelles
 *                       (à lancer après avoir corrigé des requêtes ou appliqué un fix SQL).
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SRC_DIR = path.join(ROOT, "artifacts/tkd365pro/src");
const BASELINE_PATH = path.join(ROOT, "scripts/supabase-query-baseline.json");
const CONCURRENCY = 2;
// `.from()` receivers that are not Supabase tables (storage buckets, typed arrays…).
const NON_DB_RECEIVERS = new Set(["Array", "Buffer", "Uint8Array", "Int8Array", "Set", "Map", "Object", "storage"]);

type BaselineEntry = { file: string; table: string; code: string; message: string; count: number };

function failureKey(f: { file: string; table: string; code: string; message: string }): string {
  return [f.file, f.table, f.code, f.message].join("\u0000");
}

type Probe = { table: string; params: [string, string][] };
type Site = { file: string; line: number; table: string; probe: Probe };

function walkFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walkFiles(full, out);
    else if (/\.(tsx?|jsx?)$/.test(name) && !name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

function unwrap(node: ts.Expression): ts.Expression {
  let cur = node;
  while (true) {
    if (ts.isParenthesizedExpression(cur)) cur = cur.expression;
    else if (ts.isAsExpression(cur)) cur = cur.expression;
    else if (ts.isSatisfiesExpression(cur)) cur = cur.expression;
    else if (ts.isNonNullExpression(cur)) cur = cur.expression;
    else if (ts.isTypeAssertionExpression(cur)) cur = cur.expression;
    else break;
  }
  return cur;
}

function str(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return undefined;
}

/** Literal scalar value usable in a PostgREST filter, or undefined if dynamic. */
function literal(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  const n = unwrap(node);
  const s = str(n);
  if (s !== undefined) return s;
  if (ts.isNumericLiteral(n)) return n.text;
  if (n.kind === ts.SyntaxKind.TrueKeyword) return "true";
  if (n.kind === ts.SyntaxKind.FalseKeyword) return "false";
  if (n.kind === ts.SyntaxKind.NullKeyword) return "null";
  if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(n.operand)) {
    return `-${n.operand.text}`;
  }
  return undefined;
}

/**
 * Extract all static non-null scalar literals from a write-payload expression,
 * including branches of ternaries (`c ? 'a' : 'b'`) and fallbacks (`x || 'a'`, `x ?? 'a'`).
 * Null is skipped because PostgREST `eq.null` parses "null" as a string rather than SQL NULL.
 */
export function extractStaticLiterals(node: ts.Expression | undefined, out: string[] = []): string[] {
  if (!node) return out;
  const n = unwrap(node);
  if (n.kind === ts.SyntaxKind.NullKeyword) return out;
  const lit = literal(n);
  if (lit !== undefined) {
    out.push(lit);
    return out;
  }
  if (ts.isConditionalExpression(n)) {
    extractStaticLiterals(n.whenTrue, out);
    extractStaticLiterals(n.whenFalse, out);
  } else if (
    ts.isBinaryExpression(n) &&
    (n.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
      n.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
  ) {
    extractStaticLiterals(n.left, out);
    extractStaticLiterals(n.right, out);
  }
  return out;
}

/** Same whitespace stripping supabase-js applies to select strings. */
function cleanSelect(s: string): string {
  let quoted = false;
  return s
    .split("")
    .map((c) => {
      if (/\s/.test(c) && !quoted) return "";
      if (c === '"') quoted = !quoted;
      return c;
    })
    .join("");
}

function quoteListValue(v: string): string {
  return /[,()"\s]/.test(v) ? `"${v.replace(/"/g, '\\"')}"` : v;
}

function objectKeys(node: ts.Expression | undefined): string[] {
  if (!node) return [];
  const n = unwrap(node);
  if (ts.isArrayLiteralExpression(n)) return objectKeys(n.elements[0] as ts.Expression | undefined);
  if (!ts.isObjectLiteralExpression(n)) return [];
  const keys: string[] = [];
  for (const p of n.properties) {
    if ((ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) && p.name) {
      if (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) keys.push(p.name.text);
    }
  }
  return keys;
}

function directVariableDeclarations(scope: ts.Node): ts.VariableDeclaration[] {
  const declarations: ts.VariableDeclaration[] = [];
  const addStatement = (statement: ts.Statement) => {
    if (ts.isVariableStatement(statement)) declarations.push(...statement.declarationList.declarations);
  };

  if (ts.isSourceFile(scope) || ts.isBlock(scope) || ts.isModuleBlock(scope)) {
    scope.statements.forEach(addStatement);
  } else if (ts.isCaseBlock(scope)) {
    for (const clause of scope.clauses) clause.statements.forEach(addStatement);
  } else if (
    ts.isForStatement(scope) ||
    ts.isForInStatement(scope) ||
    ts.isForOfStatement(scope)
  ) {
    const initializer = scope.initializer;
    if (initializer && ts.isVariableDeclarationList(initializer)) {
      declarations.push(...initializer.declarations);
    }
  }
  return declarations;
}

function findLocalVariableDeclaration(name: string, useSite: ts.Node): ts.VariableDeclaration | undefined {
  for (let scope: ts.Node | undefined = useSite.parent; scope; scope = scope.parent) {
    if (
      ts.isSourceFile(scope) ||
      ts.isBlock(scope) ||
      ts.isModuleBlock(scope) ||
      ts.isCaseBlock(scope) ||
      ts.isForStatement(scope) ||
      ts.isForInStatement(scope) ||
      ts.isForOfStatement(scope)
    ) {
      const declaration = directVariableDeclarations(scope).find(
        (item) => ts.isIdentifier(item.name) && item.name.text === name,
      );
      if (declaration) return declaration;
    }
  }
  return undefined;
}

export function extractWritePayload(
  node: ts.Expression | undefined,
  useSite: ts.Node,
  cols: string[] = [],
  literalValues: [string, string][] = [],
  seen = new Set<ts.VariableDeclaration>(),
): { cols: string[]; literalValues: [string, string][] } {
  if (!node) return { cols, literalValues };
  let n = unwrap(node);
  if (ts.isIdentifier(n)) {
    const declaration = findLocalVariableDeclaration(n.text, useSite);
    if (!declaration?.initializer || seen.has(declaration)) return { cols, literalValues };
    seen.add(declaration);
    return extractWritePayload(declaration.initializer, declaration, cols, literalValues, seen);
  }
  if (ts.isArrayLiteralExpression(n)) {
    for (const el of n.elements) {
      if (ts.isSpreadElement(el)) continue;
      extractWritePayload(el as ts.Expression, useSite, cols, literalValues, seen);
    }
    return { cols, literalValues };
  }
  if (!ts.isObjectLiteralExpression(n)) return { cols, literalValues };
  for (const p of n.properties) {
    if (ts.isSpreadAssignment(p)) {
      extractWritePayload(p.expression, useSite, cols, literalValues, seen);
    } else if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) {
      const key = p.name.text;
      cols.push(key);
      for (const val of extractStaticLiterals(p.initializer)) {
        literalValues.push([key, val]);
      }
    } else if (ts.isShorthandPropertyAssignment(p)) {
      cols.push(p.name.text);
    }
  }
  return { cols, literalValues };
}

const SIMPLE_OPS = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is"]);

function buildProbe(table: string, fromCall: ts.CallExpression): Probe {
  let select: string | undefined;
  const writtenCols: string[] = [];
  const filters: [string, string][] = [];
  const orders: string[] = [];

  // Walk up the method chain: from(...).a(...).b(...)
  let node: ts.Node = fromCall;
  while (
    ts.isPropertyAccessExpression(node.parent) &&
    node.parent.expression === node &&
    ts.isCallExpression(node.parent.parent)
  ) {
    const method = node.parent.name.text;
    const call = node.parent.parent;
    const [a0, a1, a2] = call.arguments;
    const col = str(a0);
    const dynamicFilter = (c: string) => {
      // Value not known statically: still verify that the column exists.
      if (!c.includes(".")) filters.push([c, "is.null"]);
    };

    if (method === "select") {
      const s = str(a0);
      select = s !== undefined ? cleanSelect(s) : "*";
    } else if (method === "insert" || method === "update" || method === "upsert") {
      const { cols, literalValues } = extractWritePayload(a0, call);
      writtenCols.push(...cols);
      for (const [c, v] of literalValues) {
        filters.push([c, `eq.${v}`]);
      }
    } else if (SIMPLE_OPS.has(method) && col) {
      const v = literal(a1);
      if (v !== undefined) filters.push([col, `${method}.${v}`]);
      else dynamicFilter(col);
    } else if (method === "in" && col) {
      if (a1 && ts.isArrayLiteralExpression(a1)) {
        const vals = a1.elements.map((e) => literal(e as ts.Expression));
        if (vals.length > 0 && vals.every((v) => v !== undefined)) {
          filters.push([col, `in.(${(vals as string[]).map(quoteListValue).join(",")})`]);
        } else dynamicFilter(col);
      } else dynamicFilter(col);
    } else if (method === "not" && col) {
      const op = str(a1);
      const v = literal(a2);
      if (op && v !== undefined) filters.push([col, `not.${op}.${v}`]);
      else dynamicFilter(col);
    } else if (method === "filter" && col) {
      const op = str(a1);
      const v = literal(a2);
      if (op && v !== undefined) filters.push([col, `${op}.${v}`]);
      else dynamicFilter(col);
    } else if ((method === "contains" || method === "containedBy" || method === "overlaps") && col) {
      dynamicFilter(col);
    } else if (method === "match" && a0 && ts.isObjectLiteralExpression(a0)) {
      for (const p of a0.properties) {
        if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) {
          const v = literal(p.initializer);
          if (v !== undefined) filters.push([p.name.text, `eq.${v}`]);
          else dynamicFilter(p.name.text);
        }
      }
    } else if (method === "or") {
      const s = str(a0);
      const opts = a1 && ts.isObjectLiteralExpression(a1) ? a1 : undefined;
      if (s !== undefined && !opts) filters.push(["or", `(${s})`]);
    } else if (method === "order" && col) {
      const opts = a1 && ts.isObjectLiteralExpression(a1) ? objectKeys(a1) : [];
      if (!opts.includes("foreignTable") && !opts.includes("referencedTable")) orders.push(col);
    }
    node = call;
  }

  let finalSelect = select ?? "*";
  if (writtenCols.length > 0) finalSelect = [finalSelect, ...new Set(writtenCols)].join(",");

  const seenFilters = new Set<string>();
  const dedupedFilters: [string, string][] = [];
  for (const pair of filters) {
    const k = `${pair[0]}\u0000${pair[1]}`;
    if (!seenFilters.has(k)) {
      seenFilters.add(k);
      dedupedFilters.push(pair);
    }
  }

  const params: [string, string][] = [["select", finalSelect], ...dedupedFilters];
  if (orders.length > 0) params.push(["order", orders.join(",")]);
  params.push(["limit", "0"]);
  return { table, params };
}

function collectSites(): Site[] {
  const sites: Site[] = [];
  for (const file of walkFiles(SRC_DIR)) {
    const text = readFileSync(file, "utf8");
    if (!text.includes(".from(")) continue;
    const kind = file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
    const visit = (n: ts.Node) => {
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === "from" &&
        n.arguments.length === 1
      ) {
        const table = str(n.arguments[0]);
        const receiver = n.expression.expression;
        const receiverName = ts.isPropertyAccessExpression(receiver)
          ? receiver.name.text
          : ts.isIdentifier(receiver)
            ? receiver.text
            : "";
        if (table && !NON_DB_RECEIVERS.has(receiverName)) {
          const { line } = sf.getLineAndCharacterOfPosition(n.getStart(sf));
          sites.push({ file: path.relative(ROOT, file), line: line + 1, table, probe: buildProbe(table, n) });
        }
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return sites;
}

type Result = { status: number; code: string; message: string } | null;
type ProbeFailure = { result: NonNullable<Result> };

export function partitionProbeFailures<T extends ProbeFailure>(
  failures: readonly T[],
): { verifiable: T[]; inconclusive: T[] } {
  return {
    verifiable: failures.filter((failure) => failure.result.code !== "57014"),
    inconclusive: failures.filter((failure) => failure.result.code === "57014"),
  };
}

async function runProbe(baseUrl: string, key: string, probe: Probe): Promise<Result> {
  const qs = probe.params.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
  const url = `${baseUrl}/rest/v1/${encodeURIComponent(probe.table)}?${qs}`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
      if (res.ok) {
        await res.arrayBuffer();
        return null;
      }
      const body = await res.text();
      if ([502, 503, 504].includes(res.status) && attempt < 2) continue;
      try {
        const j = JSON.parse(body) as { code?: string; message?: string; details?: string; hint?: string };
        return { status: res.status, code: j.code ?? String(res.status), message: j.message ?? body };
      } catch {
        return { status: res.status, code: String(res.status), message: body.slice(0, 200) };
      }
    } catch (err) {
      if (attempt < 2) continue;
      return { status: 0, code: "NETWORK", message: String(err) };
    }
  }
}

async function main() {
  const baseUrl = (process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY ?? "";
  if (!baseUrl || !key) {
    console.error("SUPABASE_URL / SUPABASE_ANON_KEY (ou VITE_*) manquants.");
    process.exit(2);
  }

  const sites = collectSites();
  // Dedupe identical probes so each distinct query hits the API once.
  const byKey = new Map<string, { probe: Probe; sites: Site[]; result?: Result }>();
  for (const s of sites) {
    const k = JSON.stringify(s.probe);
    const entry = byKey.get(k) ?? { probe: s.probe, sites: [] };
    entry.sites.push(s);
    byKey.set(k, entry);
  }
  const entries = [...byKey.values()];

  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < entries.length) {
        const e = entries[next++];
        e.result = await runProbe(baseUrl, key, e.probe);
      }
    }),
  );

  // Retry canceled probes after the main batch, when the database is no longer
  // handling the full audit workload. Persistent timeouts remain visible.
  const timedOut = entries.filter((entry) => entry.result?.code === "57014");
  if (timedOut.length > 0) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    let retryIndex = 0;
    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, timedOut.length) }, async () => {
        while (retryIndex < timedOut.length) {
          const entry = timedOut[retryIndex++];
          entry.result = await runProbe(baseUrl, key, entry.probe);
        }
      }),
    );
  }

  const failures = entries
    .filter((e) => e.result)
    .flatMap((e) => e.sites.map((s) => ({ site: s, result: e.result! })))
    .sort((a, b) => a.site.file.localeCompare(b.site.file) || a.site.line - b.site.line);
  const { verifiable, inconclusive } = partitionProbeFailures(failures);

  // Compare with the baseline of known errors (multiset by key).
  const baseline: BaselineEntry[] = existsSync(BASELINE_PATH)
    ? (JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as BaselineEntry[])
    : [];
  const remaining = new Map<string, number>();
  for (const b of baseline) remaining.set(failureKey(b), (remaining.get(failureKey(b)) ?? 0) + b.count);

  const known: typeof failures = [];
  const fresh: typeof failures = [];
  for (const f of verifiable) {
    const k = failureKey({ file: f.site.file, table: f.site.table, ...f.result });
    const n = remaining.get(k) ?? 0;
    if (n > 0) {
      remaining.set(k, n - 1);
      known.push(f);
    } else fresh.push(f);
  }
  const resolved = [...remaining.values()].reduce((a, b) => a + b, 0);

  const print = ({ site, result }: (typeof failures)[number]) =>
    console.log(`  ${site.file}:${site.line}  ${site.table}  [${result.code}] ${result.message}`);

  if (known.length) {
    console.log(`Erreurs connues (${known.length}, listées dans scripts/supabase-query-baseline.json) :`);
    known.forEach(print);
  }
  if (fresh.length) {
    console.log(`\nNOUVELLES erreurs (${fresh.length}) :`);
    fresh.forEach(print);
  }
  if (inconclusive.length) {
    console.log(
      `\nSondes inconclusives (${inconclusive.length}) — délai dépassé; elles ne prouvent pas une erreur de schéma :`,
    );
    inconclusive.forEach(print);
  }

  const byCode = new Map<string, number>();
  for (const f of failures) byCode.set(f.result.code, (byCode.get(f.result.code) ?? 0) + 1);
  console.log(
      `\n${sites.length} requêtes analysées (${entries.length} distinctes), ${failures.length} réponses en erreur` +
      ` (${verifiable.length} vérifiables, ${inconclusive.length} inconclusives)` +
      (byCode.size ? ` (${[...byCode].map(([c, n]) => `${c}: ${n}`).join(", ")})` : "") +
      ` — ${fresh.length} nouvelle(s), ${known.length} connue(s), ${resolved} corrigée(s) depuis la liste.`,
  );

  if (process.argv.includes("--update-baseline")) {
    const counts = new Map<string, BaselineEntry>();
    for (const f of verifiable) {
      const e = { file: f.site.file, table: f.site.table, code: f.result.code, message: f.result.message };
      const k = failureKey(e);
      const cur = counts.get(k);
      if (cur) cur.count++;
      else counts.set(k, { ...e, count: 1 });
    }
    const out = [...counts.values()].sort(
      (a, b) => a.file.localeCompare(b.file) || a.table.localeCompare(b.table) || a.message.localeCompare(b.message),
    );
    writeFileSync(BASELINE_PATH, JSON.stringify(out, null, 2) + "\n");
    console.log(`Liste des erreurs connues mise à jour (${failures.length} erreurs).`);
    process.exit(0);
  }

  if (resolved > 0) {
    console.log("Des erreurs connues ont disparu : lancez avec --update-baseline pour retirer ces entrées de la liste.");
  }
  if (fresh.some((f) => f.result.code === "NETWORK")) process.exit(2);
  if (inconclusive.length > 0) process.exit(2);
  process.exit(fresh.length > 0 ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(2);
  });
}

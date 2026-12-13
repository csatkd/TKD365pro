import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import ts from "typescript";

type QueryCheck = {
  file: string;
  line: number;
  table: string;
  select: string;
  params: Map<string, string>;
};

type ProbeResult = {
  query: QueryCheck;
  code: string;
  message: string;
  kind: "schema" | "access" | "network";
};

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sourceRoot = path.join(workspaceRoot, "artifacts/tkd365pro/src");
const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY ?? process.env.VITE_SUPABASE_ANON_KEY;
const concurrency = 12;
const storageMethods = new Set([
  "list",
  "upload",
  "download",
  "remove",
  "createSignedUrl",
  "createSignedUrls",
  "getPublicUrl",
  "move",
  "copy",
]);
const nonDbReceivers = new Set([
  "Array",
  "Buffer",
  "Uint8Array",
  "Int8Array",
  "Set",
  "Map",
  "Object",
  "storage",
]);

if (!supabaseUrl || !anonKey) {
  console.error(
    "Supabase configuration is missing. Set SUPABASE_URL and SUPABASE_ANON_KEY (or their VITE_ equivalents).",
  );
  process.exit(2);
}

if (!fs.existsSync(sourceRoot)) {
  console.error(`Application source directory not found: ${sourceRoot}`);
  process.exit(2);
}

function stringValue(node: ts.Expression | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  return undefined;
}

function propertyName(node: ts.CallExpression): string | undefined {
  return ts.isPropertyAccessExpression(node.expression)
    ? node.expression.name.text
    : undefined;
}

function isLiteralArray(node: ts.Expression | undefined): string[] | undefined {
  if (!node || !ts.isArrayLiteralExpression(node)) return undefined;
  const values = node.elements.map((element) =>
    ts.isExpression(element) ? stringValue(element) : undefined,
  );
  return values.every((value): value is string => value !== undefined)
    ? values
    : undefined;
}

function quoteInValue(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function filterValue(operator: string, node: ts.Expression | undefined): string {
  if (operator === "is") {
    const value = stringValue(node);
    if (value === "null" || value === "true" || value === "false") return `is.${value}`;
    if (node?.kind === ts.SyntaxKind.NullKeyword) return "is.null";
    if (node?.kind === ts.SyntaxKind.TrueKeyword) return "is.true";
    if (node?.kind === ts.SyntaxKind.FalseKeyword) return "is.false";
  }

  if (operator === "in") {
    const values = isLiteralArray(node);
    if (values) return `in.(${values.map(quoteInValue).join(",")})`;
  }

  const literal = stringValue(node);
  if (literal !== undefined) return `${operator}.${literal}`;
  if (node && (ts.isNumericLiteral(node) || node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword)) {
    return `${operator}.${node.getText()}`;
  }
  // A null check validates the column without guessing an ID or exposing values.
  return "not.is.null";
}

function isNonDbFromCall(node: ts.CallExpression): boolean {
  if (!ts.isPropertyAccessExpression(node.expression)) return true;
  const receiver = node.expression.expression;
  if (ts.isIdentifier(receiver) && nonDbReceivers.has(receiver.text)) {
    return true;
  }
  if (
    ts.isPropertyAccessExpression(receiver) &&
    receiver.name.text === "storage"
  ) {
    return true;
  }
  return false;
}

function collectQueries(filePath: string): QueryCheck[] {
  const content = fs.readFileSync(filePath, "utf8");
  const sourceFile = ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true);
  const queries: QueryCheck[] = [];

  function visit(node: ts.Node) {
    if (
      ts.isCallExpression(node) &&
      propertyName(node) === "from" &&
      node.arguments.length > 0 &&
      !isNonDbFromCall(node)
    ) {
      const table = stringValue(node.arguments[0]);
      if (table) {
        const chain: ts.CallExpression[] = [node];
        let current: ts.Node = node;
        while (
          current.parent &&
          ts.isPropertyAccessExpression(current.parent) &&
          current.parent.expression === current &&
          current.parent.parent &&
          ts.isCallExpression(current.parent.parent) &&
          current.parent.parent.expression === current.parent
        ) {
          current = current.parent.parent;
          chain.push(current as ts.CallExpression);
        }

        // Supabase Storage uses the same .from() entry point, but these calls
        // address buckets/objects rather than Postgres relations.
        if (chain.some((call) => storageMethods.has(propertyName(call) ?? ""))) {
          ts.forEachChild(node, visit);
          return;
        }

        let select = "*";
        const params = new Map<string, string>();
        for (const call of chain) {
          const method = propertyName(call);
          const args = call.arguments;
          if (method === "select" && args.length) {
            const rawSelect = stringValue(args[0]);
            if (rawSelect !== undefined) {
              select = rawSelect.replace(/\s+/g, "");
            }
          } else if (
            ["eq", "neq", "gt", "gte", "lt", "lte", "like", "ilike", "is", "in"].includes(
              method ?? "",
            ) &&
            args.length >= 2
          ) {
            const column = stringValue(args[0]);
            if (column) params.set(column, filterValue(method!, args[1]));
          } else if (method === "not" && args.length >= 3) {
            const column = stringValue(args[0]);
            const operator = stringValue(args[1]);
            if (column && operator) {
              const val = filterValue(operator, args[2]);
              params.set(column, val.startsWith("not.") ? val : `not.${val}`);
            }
          } else if (method === "order" && args.length) {
            const column = stringValue(args[0]);
            const opts = args[1];
            const hasForeignTable =
              opts &&
              ts.isObjectLiteralExpression(opts) &&
              opts.properties.some(
                (p) =>
                  ts.isPropertyAssignment(p) &&
                  (p.name.getText(sourceFile) === "foreignTable" ||
                    p.name.getText(sourceFile) === "referencedTable"),
              );
            if (column && !hasForeignTable) {
              params.set(`${column}.order`, "asc");
            }
          }
        }

        const position = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        queries.push({
          file: path.relative(workspaceRoot, filePath),
          line: position.line + 1,
          table,
          select,
          params,
        });
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return queries;
}

function findSourceFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== "generated") {
        files.push(...findSourceFiles(fullPath));
      }
    } else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

function makeUrl(query: QueryCheck): string {
  const url = new URL(`/rest/v1/${encodeURIComponent(query.table)}`, supabaseUrl);
  url.searchParams.set("select", query.select);
  url.searchParams.set("limit", "0");
  for (const [key, value] of query.params) {
    if (key.endsWith(".order")) {
      url.searchParams.set("order", `${key.slice(0, -6)}.${value}`);
    } else {
      url.searchParams.set(key, value);
    }
  }
  return url.toString();
}

async function probe(query: QueryCheck): Promise<ProbeResult | undefined> {
  try {
    const response = await fetch(makeUrl(query), {
      headers: { apikey: anonKey!, accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return undefined;

    const payload = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    const code = typeof payload.code === "string" ? payload.code : `HTTP_${response.status}`;
    const message =
      typeof payload.message === "string" ? payload.message : response.statusText;
    const kind =
      code === "42P17" || code === "42501" || code.startsWith("PGRST3")
        ? "access"
        : "schema";
    return { query, code, message, kind };
  } catch (error) {
    return {
      query,
      code: "NETWORK",
      message: error instanceof Error ? error.message : String(error),
      kind: "network",
    };
  }
}

const queries = findSourceFiles(sourceRoot).flatMap(collectQueries);
const unique = new Map<string, QueryCheck>();
for (const query of queries) unique.set(makeUrl(query), query);
const checks = [...unique.values()];
const failures: ProbeResult[] = [];
let cursor = 0;

async function worker() {
  while (cursor < checks.length) {
    const query = checks[cursor++];
    const result = await probe(query);
    if (result) failures.push(result);
  }
}

console.log(`Checking ${checks.length} unique Supabase queries from ${queries.length} call sites…`);
await Promise.all(Array.from({ length: Math.min(concurrency, checks.length) }, worker));

const byKind = {
  schema: failures.filter((failure) => failure.kind === "schema"),
  access: failures.filter((failure) => failure.kind === "access"),
  network: failures.filter((failure) => failure.kind === "network"),
};

if (byKind.schema.length) {
  console.error(`\nSCHEMA issues: ${byKind.schema.length}`);
  for (const item of byKind.schema) {
    console.error(
      `  ${item.code} ${item.query.file}:${item.query.line} — ${item.query.table}: ${item.message}`,
    );
  }
}

if (byKind.network.length) {
  console.error(`\nNETWORK issues: ${byKind.network.length}`);
  for (const item of byKind.network) {
    console.error(
      `  ${item.code} ${item.query.file}:${item.query.line} — ${item.query.table}: ${item.message}`,
    );
  }
}

if (byKind.access.length) {
  const grouped = new Map<string, { code: string; table: string; message: string; count: number; sample: string }>();
  for (const item of byKind.access) {
    const key = `${item.code}:${item.query.table}:${item.message}`;
    const existing = grouped.get(key);
    if (existing) {
      existing.count++;
    } else {
      grouped.set(key, {
        code: item.code,
        table: item.query.table,
        message: item.message,
        count: 1,
        sample: `${item.query.file}:${item.query.line}`,
      });
    }
  }
  console.error(`\nACCESS issues: ${byKind.access.length} (${grouped.size} tables)`);
  for (const entry of grouped.values()) {
    console.error(
      `  ${entry.code} ${entry.table} (${entry.count}×, e.g. ${entry.sample}): ${entry.message}`,
    );
  }
}

const passed = checks.length - failures.length;
console.log(
  `\nResult: ${passed}/${checks.length} queries accepted; ${byKind.schema.length} schema errors, ${byKind.access.length} access blockers, ${byKind.network.length} network errors.`,
);

if (byKind.schema.length || byKind.network.length) process.exitCode = 1;

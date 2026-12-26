import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import {
  extractStaticLiterals,
  extractWritePayload,
  partitionProbeFailures,
} from "../src/check-supabase-queries.ts";

function parseExpression(text) {
  const source = ts.createSourceFile(
    "fixture.ts",
    `const payload = ${text};`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS,
  );
  const declaration = source.statements[0].declarationList.declarations[0];
  return { expression: declaration.initializer, useSite: declaration };
}

function extractPayload(text) {
  const { expression, useSite } = parseExpression(text);
  return extractWritePayload(expression, useSite);
}

test("extracts columns and enum-like and UUID-like values from an inline object", () => {
  const result = extractPayload(
    `{ status: "not-a-real-status", athlete_id: "not-a-uuid", active: true }`,
  );

  assert.deepEqual(result.cols, ["status", "athlete_id", "active"]);
  assert.deepEqual(result.literalValues, [
    ["status", "not-a-real-status"],
    ["athlete_id", "not-a-uuid"],
    ["active", "true"],
  ]);
});

test("extracts writes from every object in a multi-element insert array", () => {
  const result = extractPayload(
    `[{ status: "INVALID_FIRST" }, { athlete_id: "invalid-second-uuid" }, { status: "INVALID_THIRD" }]`,
  );

  assert.deepEqual(result.cols, ["status", "athlete_id", "status"]);
  assert.deepEqual(result.literalValues, [
    ["status", "INVALID_FIRST"],
    ["athlete_id", "invalid-second-uuid"],
    ["status", "INVALID_THIRD"],
  ]);
});

test("extracts both ternary branches and logical fallback literals", () => {
  const { expression } = parseExpression(
    `condition ? "INVALID_TRUE" : choice || "INVALID_OR"`,
  );
  assert.deepEqual(extractStaticLiterals(expression), [
    "INVALID_TRUE",
    "INVALID_OR",
  ]);

  const nullish = parseExpression(`choice ?? "INVALID_NULLISH"`);
  assert.deepEqual(extractStaticLiterals(nullish.expression), ["INVALID_NULLISH"]);

  const result = extractPayload(
    `{ status: condition ? "INVALID_TRUE" : choice || "INVALID_OR", category: choice ?? "INVALID_NULLISH" }`,
  );
  assert.deepEqual(result.literalValues, [
    ["status", "INVALID_TRUE"],
    ["status", "INVALID_OR"],
    ["category", "INVALID_NULLISH"],
  ]);
});

test("unwraps type assertions before extracting values", () => {
  const result = extractPayload(
    `{ status: ("INVALID_ENUM" as Status), athlete_id: <string>"invalid-uuid" }`,
  );

  assert.deepEqual(result.literalValues, [
    ["status", "INVALID_ENUM"],
    ["athlete_id", "invalid-uuid"],
  ]);
});

test("keeps null-valued columns but skips null as a filter literal", () => {
  const result = extractPayload(
    `{ nullable: null, status: condition ? null : "INVALID_ENUM" }`,
  );

  assert.deepEqual(result.cols, ["nullable", "status"]);
  assert.deepEqual(result.literalValues, [["status", "INVALID_ENUM"]]);
  assert.deepEqual(extractStaticLiterals(parseExpression("null").expression), []);
});

test("treats statement timeouts as inconclusive instead of schema mismatches", () => {
  const failures = [
    { result: { code: "57014", message: "statement timeout" } },
    { result: { code: "PGRST204", message: "column not found" } },
    { result: { code: "42501", message: "permission denied" } },
  ];

  const partitioned = partitionProbeFailures(failures);
  assert.deepEqual(partitioned.inconclusive, [failures[0]]);
  assert.deepEqual(partitioned.verifiable, [failures[1], failures[2]]);
});

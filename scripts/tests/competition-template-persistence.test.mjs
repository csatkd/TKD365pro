import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  deleteCompetitionTemplate,
  duplicateCompetitionTemplate,
  loadCompetitionTemplates,
  runCompetitionTemplateMutation,
  saveCompetitionTemplate,
} from '../../artifacts/tkd365pro/src/app/federation-settings/competitionTemplatePersistence.ts';

const page = readFileSync(
  new URL('../../artifacts/tkd365pro/src/app/federation-settings/page.tsx', import.meta.url),
  'utf8',
);

const baseTemplate = {
  id: 'template-1',
  name: 'Championnat national',
  description: 'Épreuve annuelle',
  comp_type: 'Kyorugi',
  level: 'national',
  location: 'Complexe sportif',
  city: 'Abidjan',
  venue: 'Salle principale',
  organizer: 'FITKD',
  capacity: 200,
  tatami_count: 4,
  require_medical_cert: true,
  require_licence: true,
  registration_duration_days: 14,
  is_active: true,
  created_at: '2026-01-01T00:00:00.000Z',
};

class TemplateQuery {
  constructor(database) {
    this.database = database;
    this.action = 'select';
    this.filters = [];
  }

  select() {
    this.returning = true;
    return this;
  }

  order(column, options) {
    assert.equal(column, 'created_at');
    assert.deepEqual(options, { ascending: false });
    this.orderBy = column;
    return this.execute();
  }

  insert(values) {
    this.action = 'insert';
    this.values = values;
    return this;
  }

  update(values) {
    this.action = 'update';
    this.values = values;
    return this;
  }

  delete() {
    this.action = 'delete';
    return this;
  }

  eq(column, value) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  async single() {
    return this.execute({ single: true });
  }

  async execute({ single = false } = {}) {
    const forcedError = this.database.failAction === this.action;
    if (forcedError) {
      this.database.failAction = null;
      return { data: null, error: { message: `Rejected ${this.action}` } };
    }

    if (this.action === 'select') {
      const rows = [...this.database.rows]
        .sort((left, right) => String(right[this.orderBy] ?? '').localeCompare(String(left[this.orderBy] ?? '')))
        .map((row) => ({ ...row }));
      return { data: rows, error: null };
    }

    if (this.action === 'insert') {
      const row = {
        id: `template-${++this.database.nextId}`,
        created_at: `2026-02-0${this.database.nextId}T00:00:00.000Z`,
        ...this.values,
      };
      this.database.rows.push(row);
      return { data: single ? { ...row } : null, error: null };
    }

    const matching = this.database.rows.filter((row) => this.filters.every((filter) => filter(row)));
    if (this.action === 'update') {
      if (matching.length === 0) return { data: null, error: { message: 'Template not found' } };
      Object.assign(matching[0], this.values);
      return { data: single ? { ...matching[0] } : matching.map((row) => ({ ...row })), error: null };
    }

    if (this.action === 'delete') {
      this.database.rows = this.database.rows.filter((row) => !this.filters.every((filter) => filter(row)));
      return { data: null, error: null };
    }

    throw new Error(`Unexpected query action: ${this.action}`);
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }
}

function createSupabase(rows = []) {
  const database = { rows: rows.map((row) => ({ ...row })), nextId: 1, failAction: null };
  return {
    database,
    from(table) {
      assert.equal(table, 'competition_templates');
      return new TemplateQuery(database);
    },
  };
}

async function runMutation(supabase, mutate, messages = []) {
  let visibleRows = [{ ...baseTemplate, id: 'stale-local-card' }];
  let visibleLoadError = null;
  const success = await runCompetitionTemplateMutation({
    supabase,
    mutate,
    successMessage: 'Mutation réussie',
    errorPrefix: 'Échec de la mutation :',
    onTemplatesLoaded(rows, error) {
      visibleRows = rows;
      visibleLoadError = error;
    },
    notify(message, type) {
      messages.push({ message, type });
    },
  });
  return { success, visibleRows, visibleLoadError };
}

test('new and edited template values are read from durable storage after reload', async () => {
  const supabase = createSupabase();
  const createdPayload = {
    ...baseTemplate,
    id: undefined,
    created_at: undefined,
    name: 'Open de Côte d’Ivoire',
    description: 'Édition 2026',
  };
  delete createdPayload.id;
  delete createdPayload.created_at;

  const createOutcome = await runMutation(supabase, () => saveCompetitionTemplate(supabase, null, createdPayload));
  assert.equal(createOutcome.success, true);
  assert.equal(createOutcome.visibleRows[0].name, createdPayload.name);
  assert.deepEqual(createOutcome.visibleRows[0].description, createdPayload.description);

  const createdId = createOutcome.visibleRows[0].id;
  const editedPayload = { ...createdPayload, name: 'Open national de Côte d’Ivoire', capacity: 320 };
  const editOutcome = await runMutation(supabase, () => saveCompetitionTemplate(supabase, createdId, editedPayload));
  assert.equal(editOutcome.success, true);

  // A separate read represents a fresh page mount after a browser reload.
  const afterReload = await loadCompetitionTemplates(supabase);
  assert.equal(afterReload.error, null);
  assert.equal(afterReload.data[0].name, editedPayload.name);
  assert.equal(afterReload.data[0].capacity, editedPayload.capacity);
});

test('duplicate and delete actions refresh the visible list from durable storage', async () => {
  const supabase = createSupabase([baseTemplate]);

  const duplicateOutcome = await runMutation(
    supabase,
    () => duplicateCompetitionTemplate(supabase, baseTemplate),
  );
  assert.equal(duplicateOutcome.success, true);
  assert.equal(duplicateOutcome.visibleRows.length, 2);
  assert.equal(duplicateOutcome.visibleRows[0].name, 'Championnat national (copie)');

  const copy = duplicateOutcome.visibleRows[0];
  const deleteOutcome = await runMutation(supabase, () => deleteCompetitionTemplate(supabase, copy.id));
  assert.equal(deleteOutcome.success, true);
  assert.deepEqual(deleteOutcome.visibleRows.map((row) => row.id), [baseTemplate.id]);
});

test('failed create, edit, duplicate, and delete show errors and replace stale cards', async () => {
  const cases = [
    {
      action: 'insert',
      mutate: (supabase) => saveCompetitionTemplate(supabase, null, { ...baseTemplate, id: undefined }),
    },
    {
      action: 'update',
      mutate: (supabase) => saveCompetitionTemplate(supabase, baseTemplate.id, { name: 'Changed' }),
    },
    {
      action: 'insert',
      mutate: (supabase) => duplicateCompetitionTemplate(supabase, baseTemplate),
    },
    {
      action: 'delete',
      mutate: (supabase) => deleteCompetitionTemplate(supabase, baseTemplate.id),
    },
  ];

  for (const { action, mutate } of cases) {
    const supabase = createSupabase([baseTemplate]);
    supabase.database.failAction = action;
    const messages = [];
    const outcome = await runMutation(supabase, () => mutate(supabase), messages);

    assert.equal(outcome.success, false, `${action} must fail`);
    assert.equal(outcome.visibleLoadError, null);
    assert.deepEqual(outcome.visibleRows.map((row) => row.id), [baseTemplate.id]);
    assert.deepEqual(messages, [{ message: `Échec de la mutation : Rejected ${action}`, type: 'error' }]);
    assert.equal(messages.some(({ type }) => type === 'success'), false);
  }
});

test('a failed refresh clears stale cards and reports the database read error', async () => {
  const supabase = createSupabase([baseTemplate]);
  supabase.database.failAction = 'select';
  const messages = [];

  const outcome = await runMutation(
    supabase,
    async () => ({ error: { message: 'Write rejected' } }),
    messages,
  );

  assert.equal(outcome.success, false);
  assert.deepEqual(outcome.visibleRows, []);
  assert.equal(outcome.visibleLoadError, 'Rejected select');
  assert.deepEqual(messages, [{ message: 'Échec de la mutation : Write rejected', type: 'error' }]);
  assert.equal(messages.some(({ type }) => type === 'success'), false);
});

test('the settings page routes all CRUD actions through the tested persistence flow', () => {
  assert.match(page, /loadCompetitionTemplates\(supabase\)/);
  assert.match(page, /runCompetitionTemplateMutation\(\{/g);
  assert.match(page, /saveCompetitionTemplate\(supabase, editingTemplate\?\.id \?\? null, payload\)/);
  assert.match(page, /duplicateCompetitionTemplate\(supabase, template\)/);
  assert.match(page, /deleteCompetitionTemplate\(supabase, template\.id\)/);
});

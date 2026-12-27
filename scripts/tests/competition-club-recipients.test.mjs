import assert from 'node:assert/strict';
import test from 'node:test';
import { handleClubPreview } from '../../artifacts/api-server/src/legacy/routes/competition/auto-publish/club-preview.ts';

// Read/update-only fake: any insert, upsert or RPC (i.e. a send) throws.
function fakeSupabase(tables) {
  return {
    from(table) {
      const filters = [];
      let patch = null;
      let window = null;
      const run = () => {
        let rows = (tables[table] ?? []).filter((row) => filters.every((f) => f(row)));
        if (patch) rows.forEach((row) => Object.assign(row, patch));
        if (window) rows = rows.slice(window[0], window[1] + 1);
        return { data: rows.map((row) => ({ ...row })), error: null };
      };
      const query = {
        select: () => query,
        order: () => query,
        eq: (key, value) => { filters.push((row) => row[key] === value); return query; },
        in: (key, values) => { filters.push((row) => values.includes(row[key])); return query; },
        range: (from, to) => { window = [from, to]; return query; },
        update: (values) => { patch = values; return query; },
        maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
        then: (resolve, reject) => Promise.resolve(run()).then(resolve, reject),
      };
      return query;
    },
  };
}

const medal = (id, name, club, extra = {}) => ({
  id, competition_id: 'c1', athlete_id: null, athlete_name: name, athlete_club: club,
  category_name: '-58 kg', medal: 'gold', publish_status: 'draft', ...extra,
});

function fixture(phase = 'results') {
  return {
    competition_workflow_states: [{ competition_id: 'c1', phase }],
    competition_final_results: [
      medal('r1', 'Awa', 'Étoile'),
      medal('r2', 'Koffi', 'Lions'),
      medal('r3', 'Yao', 'Inconnu TKD'),
      medal('r4', 'Aya', 'Aigles'),
    ],
    clubs: [
      { id: 'etoile', name: 'Etoile' },
      { id: 'lions', name: 'Lions' },
      { id: 'a1', name: 'Aigles', city: 'Abidjan' },
      { id: 'a2', name: 'aigles', city: 'Bouaké' },
    ],
    user_profiles: [
      { id: 'm1', role: 'club', is_active: true, club_id: 'etoile', email: 'secret@example.test', phone: '0700000000' },
      { id: 'm2', role: 'club', is_active: false, club_id: 'lions', email: 'off@example.test' },
      { id: 'aya', role: 'athlete', full_name: 'Aya', club_id: 'a2', email: 'aya@example.test' },
    ],
  };
}

const call = async (tables, relink) => {
  const response = await handleClubPreview(fakeSupabase(tables), { competition_id: 'c1', preview: true, relink });
  return { status: response.status, text: await response.clone().text(), body: await response.json() };
};
const statuses = (body) => Object.fromEntries(body.clubs.map((club) => [club.athletes[0].athleteName, club.status]));

test('preview flags missing managers, unknown and homonymous clubs without contact details', async () => {
  const { body, text } = await call(fixture());
  assert.deepEqual(statuses(body), { Awa: 'ready', Koffi: 'no_active_manager', Yao: 'unknown', Aya: 'homonym' });
  assert.doesNotMatch(text, /@example|0700000000/);
  assert.deepEqual(body.directory.map((club) => club.id), ['etoile', 'lions']);
});

test('staff can attach an unknown or homonymous medal before publication', async () => {
  const tables = fixture();
  await call(tables, { result_id: 'r3', club_id: 'etoile' });
  const { body } = await call(tables, { result_id: 'r4', athlete_profile_id: 'aya' });
  assert.equal(tables.competition_final_results[2].athlete_club, 'Etoile');
  assert.equal(tables.competition_final_results[3].athlete_id, 'aya');
  assert.equal(body.clubs.find((club) => club.key === 'a2').status, 'no_active_manager');
});

test('ambiguous choices and published results cannot be changed', async () => {
  assert.equal((await call(fixture(), { result_id: 'r3', club_id: 'a1' })).status, 409);
  assert.equal((await call(fixture(), { result_id: 'r4', athlete_profile_id: 'm1' })).status, 400);
  assert.equal((await call(fixture('published'), { result_id: 'r3', club_id: 'etoile' })).status, 409);
});

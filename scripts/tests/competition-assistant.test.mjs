import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompetitionAssistant, assistantDuration, assistantSnapshotFresh,
  assistantBrief, assistantDateTime, compareAssistantScenarios,
} from '../../artifacts/tkd365pro/src/lib/competitionAssistant.ts';

const asOf = '2026-12-27T09:00:00Z';
const start = Date.parse(asOf);
const minute = 60000;
const ok = data => ({ ok: true, data });
const bad = { ok: false, reason: 'unavailable' };
const slot = (id, patch = {}) => ({
  id, competition_id: 'comp-a', tatami_number: 1, match_id: 'match-' + id,
  category_name: 'Seniors', red_athlete: 'PERSONNE ROUGE', blue_athlete: 'PERSONNE BLEUE', round_name: 'Demi-finale',
  scheduled_time: asOf, duration_minutes: 5, slot_status: 'scheduled', called_at: null, ...patch,
});
const session = (n = 1, patch = {}) => ({
  id: 'session-' + n, competition_id: 'comp-a', tatami_number: n,
  tatami_status: 'idle', is_running: false, current_match_id: null, ...patch,
});
const snapshot = (rows, sessions = [session()], patch = {}) => ({
  ownerId: 'user-a', competitionId: 'comp-a', observedAt: asOf,
  sessions: ok(sessions), slots: ok(rows), categories: ok([{ id: 'cat-a', competition_id: 'comp-a', name: 'Seniors', comp_type: 'Combat' }]),
  medicalOpen: bad, protestsOpen: bad, ...patch,
});
const forecast = (rows, sessions, gap = 0, patch) => buildCompetitionAssistant(snapshot(rows, sessions, patch), gap);

test('same snapshot yields exactly the same result without mutating source', () => {
  const source = snapshot([slot('b'), slot('a')]); const before = structuredClone(source);
  assert.deepEqual(buildCompetitionAssistant(source, 2), buildCompetitionAssistant(source, 2));
  assert.deepEqual(source, before);
});
test('two independent tatamis run in parallel; overall finish is the latest', () => {
  const r = forecast([slot('a'), slot('b', { tatami_number: 2, duration_minutes: 8 })], [session(1), session(2)]);
  assert.equal(r.projectedFinish, start + 8*minute);
  assert.deepEqual(r.forecasts.map(x => x.estimatedAt), [start,start]);
});
test('scenario interval changes projected start and finish; no trailing buffer', () => {
  const r = forecast([slot('a'), slot('b'), slot('c')], [session()], 2);
  assert.equal(r.status, 'forecast');
  assert.deepEqual(r.forecasts.map(f => (f.estimatedAt-start)/minute), [0,7,14]);
  assert.equal(r.projectedFinish, start + 19*minute);
  assert.equal(r.baselineFinish, start + 15*minute);
  assert.equal(r.forecasts[2].baselineAt, start + 10*minute);
});
test('gap uses idle time already present and does not start early', () => {
  const r = forecast([slot('a'), slot('b', { scheduled_time: '2026-12-27T09:20:00Z' })], [session()], 5);
  assert.equal(r.forecasts[1].estimatedAt, start + 20*minute);
  assert.equal(r.projectedFinish, r.baselineFinish);
});
test('past-but-scheduled slots never estimated before the snapshot', () => {
  const r = forecast([slot('a', { scheduled_time: '2026-12-27T08:50:00Z' })]);
  assert.equal(r.forecasts[0].estimatedAt, start);
  assert.equal(r.forecasts[0].delayMinutes, 10);
});
test('already-called slot retains priority without starting before official time', () => {
  const r = forecast([slot('a'), slot('b', { called_at: '2026-12-27T08:59:00Z', scheduled_time: '2026-12-27T09:03:00Z' })]);
  assert.deepEqual(r.forecasts.map(f => f.slotId), ['b','a']);
  assert.equal(r.forecasts[0].estimatedAt, start+3*minute);
  assert.equal(r.forecasts[0].called, true);
});
test('active match reserves its entire recorded duration, never uses round timer as match duration', () => {
  const r = forecast([slot('a', { slot_status: 'in_progress', duration_minutes: 8 }), slot('b')], [session(1, { tatami_status: 'active', current_match_id: 'match-a', is_running: true, time_remaining_secs: 12 })], 2);
  assert.equal(r.forecasts[0].estimatedAt, start+10*minute);
  assert.equal(r.projectedFinish, start+15*minute);
});
test('active match can be identified by stable slot ID', () => {
  const r = forecast([slot('a', { slot_status: 'in_progress' })], [session(1, { tatami_status: 'active', current_match_id: 'a', is_running: true })]);
  assert.equal(r.projectedFinish, start+5*minute);
  assert.equal(r.forecasts.length, 0);
});
test('unmatched active identity prevents local and global forecasting', () => {
  const r = forecast([slot('a', { slot_status: 'in_progress' }), slot('b')], [session(1, { tatami_status: 'active', current_match_id: 'unrelated' })]);
  assert.equal(r.status, 'partial'); assert.equal(r.projectedFinish, null); assert.equal(r.forecasts.length, 0);
  assert.match(r.tatamis[0].reason, /Identité/);
});
test('running session without an active slot is not silently treated as available', () => {
  const r = forecast([slot('a')], [session(1, { tatami_status: 'active', is_running: true, current_match_id: 'match-a' })]);
  assert.equal(r.status, 'partial'); assert.match(r.tatamis[0].reason, /non concordant/);
});
test('retained completed match identity with stopped session can be used', () => {
  const r = forecast([slot('old', { slot_status: 'completed' }), slot('a')], [session(1, { current_match_id: 'match-old' })]);
  assert.equal(r.status, 'forecast'); assert.equal(r.forecasts.length, 1);
});
test('paused, closed or absent session blocks projections with future matches', () => {
  for (const sessions of [[session(1, { tatami_status: 'break' })], [session(1, { tatami_status: 'closed' })], []]) {
    const r = forecast([slot('a')], sessions);
    assert.equal(r.status, 'partial'); assert.equal(r.forecasts.length, 0);
    assert.match(r.tatamis[0].reason, /Session absente/);
  }
});
test('duplicate sessions block even when one appears valid', () => {
  const r = forecast([slot('a')], [session(), session(1, { id: 'duplicate' })]);
  assert.equal(r.status, 'partial'); assert.match(r.tatamis[0].reason, /Plusieurs/);
});
test('multiple active, multiple called, or active plus called blocks a file', () => {
  for (const rows of [
    [slot('a', { slot_status: 'in_progress' }), slot('b', { slot_status: 'in_progress' })],
    [slot('a', { called_at: asOf }), slot('b', { called_at: asOf })],
    [slot('a', { slot_status: 'in_progress' }), slot('b', { called_at: asOf })],
  ]) {
    const r = forecast(rows); assert.equal(r.status,'partial'); assert.match(r.tatamis[0].reason, /Conflit/);
  }
});
test('absent or corrupt call timestamp is not treated as uncalled', () => {
  for (const value of [undefined, 'invalid', '']) {
    const r = forecast([slot('a', { called_at: value })]); assert.equal(r.status,'partial'); assert.match(r.tatamis[0].reason, /appels/);
  }
});
test('unrecorded or unrealistic duration prevents an invented passage estimate', () => {
  for (const v of [undefined, null, -1, 0, NaN, '5', 1441]) {
    assert.equal(assistantDuration(v), null);
    const r = forecast([slot('a', { duration_minutes: v })]);
    assert.equal(r.missingDuration, 1); assert.equal(r.forecasts.length, 0); assert.equal(r.projectedFinish, null);
  }
});
test('missing scheduled time blocks its local queue', () => {
  const r = forecast([slot('a', { scheduled_time: 'invalid' }), slot('b')]);
  assert.equal(r.missingTime, 1); assert.equal(r.forecasts.length, 0); assert.equal(r.status, 'partial');
});
test('unassigned open slot blocks overall finish but allows valid local forecasts', () => {
  const r = forecast([slot('a'), slot('b', { tatami_number: null })]);
  assert.equal(r.unassigned, 1); assert.equal(r.projectedFinish, null); assert.equal(r.forecasts.length, 1);
});
test('sessions unavailable leaves the slots summary but suppresses all ETA', () => {
  const r = forecast([slot('a')], [], 0, { sessions: bad });
  assert.equal(r.progress.total.pending,1); assert.equal(r.status,'partial'); assert.equal(r.forecasts.length,0);
});
test('slot read failed differs from valid empty data', () => {
  const r = forecast([], [], 0, { slots: bad });
  assert.equal(r.status,'unavailable'); assert.equal(r.progress,null);
  assert.equal(forecast([], []).status,'no_remaining');
});
test('completed and cancelled slots excluded from workload and forecasts', () => {
  const r = forecast([slot('done', { slot_status: 'completed', duration_minutes: null }), slot('cancel', { slot_status: 'cancelled', tatami_number: null })]);
  assert.equal(r.status,'no_remaining'); assert.equal(r.unassigned,0); assert.equal(r.missingDuration,0);
  assert.equal(r.progress.total.completed,1); assert.equal(r.progress.total.cancelled,1);
  assert.equal(r.projectedFinish,null);
});
test('planned overlap counts only open intervals, never completed or cancelled', () => {
  const r = forecast([slot('a'), slot('b'), slot('c', { slot_status:'completed' }), slot('d', { slot_status:'cancelled' })]);
  assert.equal(r.overlaps,1);
});
test('load review requires verified free lower-load session and three pending gap', () => {
  const rows = [slot('a'),slot('b'),slot('c')];
  assert.deepEqual(forecast(rows,[session(1),session(2)]).loadReview,{ busyTatami:1,lightTatami:2,pendingGap:3 });
  assert.equal(forecast(rows,[session(1),session(2,{tatami_status:'break'})]).loadReview,null);
  assert.equal(forecast(rows,[session(1)]).loadReview,null);
});
test('partial coverage never yields a global load review', () => {
  const r = forecast([slot('a'),slot('b'),slot('c'),slot('invalid',{tatami_number:null})],[session(1),session(2)]);
  assert.equal(r.loadReview,null);
});
test('freshness rejects offline, stale, future and invalid snapshots', () => {
  assert.equal(assistantSnapshotFresh(asOf,start+90000,true),true);
  assert.equal(assistantSnapshotFresh(asOf,start+90001,true),false);
  assert.equal(assistantSnapshotFresh(asOf,start,false),false);
  assert.equal(assistantSnapshotFresh(asOf,start-1,true),false);
  assert.equal(assistantSnapshotFresh('bad',start,true),false);
});
test('unknown buffer chooses 0; no undocumented buffer used', () => {
  assert.equal(forecast([slot('a')], [session()], 100).buffer,0);
});
test('aggregate report and coordination draft contain no athlete names or medical data', () => {
  const r = forecast([slot('a')]);
  for (const kind of ['report','coordination']) {
    const text = assistantBrief(r,'Open CSA',kind);
    assert.match(text,/Open CSA/); assert.match(text,/non officielles/);
    assert.doesNotMatch(text,/PERSONNE ROUGE|PERSONNE BLEUE|medical/i);
  }
});
test('partial report explicitly states nonverifiable finish and reports limits', () => {
  const r = forecast([slot('a'),slot('b',{tatami_number:null})]);
  const text = assistantBrief(r,'Open CSA','report');
  assert.match(text,/Fin projetée des créneaux restants : non vérifiable/);
  assert.match(text,/Limites/);
});
test('projection date and time use Abidjan, including next-day rollovers', () => {
  const r = forecast([slot('a', { scheduled_time:'2026-12-27T23:58:00Z' })]);
  assert.match(assistantDateTime(r.projectedFinish),/28\/12.*00:03/);
});

test('local scenario comparison gives four consistent planning outcomes from one unchanged snapshot', () => {
  const source = snapshot([slot('a'), slot('b'), slot('c')]);
  const before = structuredClone(source);
  const results = compareAssistantScenarios(source);
  assert.deepEqual(results.map(r => r.buffer), [0, 2, 5, 10]);
  assert.deepEqual(results.map(r => (r.projectedFinish-start)/minute), [15,19,25,35]);
  assert.deepEqual(results.map(r => r.shiftMinutes), [0,4,10,20]);
  assert.deepEqual(results.map(r => r.delayedAtLeast10), [1,1,2,2]);
  assert.deepEqual(source,before);
  assert.ok(!JSON.stringify(results).includes('PERSONNE'));
});
test('the comparison is suppressed for incomplete, invalid, disconnected-session or finished schedules', () => {
  for (const source of [
    snapshot([slot('a',{duration_minutes:null})]),
    snapshot([slot('a',{tatami_number:null})]),
    snapshot([slot('a')], []),
    snapshot([slot('a')], [session()], {slots:bad}),
    snapshot([slot('a',{slot_status:'completed'})]),
  ]) assert.equal(compareAssistantScenarios(source),null);
});
test('parallel tatamis and existing schedule gaps are never replaced by a fictitious total duration', () => {
  const results = compareAssistantScenarios(snapshot([
    slot('a'),slot('b',{scheduled_time:'2026-12-27T09:30:00Z'}),
    slot('c',{tatami_number:2,duration_minutes:10})
  ],[session(),session(2)]));
  assert.deepEqual(results.map(r => (r.projectedFinish-start)/minute),[35,35,35,35]);
  assert.deepEqual(results.map(r => r.shiftMinutes),[0,0,0,0]);
  assert.deepEqual(results.map(r => r.delayedAtLeast10),[0,0,0,0]);
});

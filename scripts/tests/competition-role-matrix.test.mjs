import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canEnterMatchScores, isScoreEntryPath, canAccessProtectedPathForProfile, resolveRedirect, dashboardForUser } from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';
import { getArbiterModulePermissions, isRouteAllowedForRole, getPermissions } from '../../artifacts/tkd365pro/src/lib/rolePermissions.ts';
import { ROLE_GETTING_STARTED } from '../../artifacts/tkd365pro/src/lib/roleGettingStarted.ts';

const paths = ['/tatami-scoring', '/arbitre-live-scoring', '/arbiter-tatami-scoring',
  '/referee-scoring', '/staff-kyorugi-scoring', '/staff-casse-scoring',
  '/casse-judge-scoring', '/match-result-entry', '/match-scoring-input',
  '/score-input', '/referee-tournament-scoring', '/arbiter-score-submission'];
const user = { email_confirmed_at: '2027-01-01', user_metadata: { role: 'arbitre', is_admin: true, is_super_admin: true } };
const profile = (role, extra = {}) => ({ role, is_active: true, profile_completed_at: '2027-01-01', ...extra });
const known = new Set(paths);
for (const role of ['federation', 'ligue', 'club', 'coach', 'maitre', 'athlete', 'organisateur', 'arbitre']) {
  for (const path of paths) {
    test(role + ' → ' + path, () => {
      const expected = role === 'arbitre';
      const p = profile(role);
      assert.equal(isScoreEntryPath(path), true);
      assert.equal(canEnterMatchScores(p), expected);
      assert.equal(canAccessProtectedPathForProfile(path, p), expected);
      assert.equal(isRouteAllowedForRole(path, role, false), expected);
      assert.equal(resolveRedirect(path, user, p, '', known), expected ? null : dashboardForUser(p));
    });
  }
}
test('active super-admin allowed; ordinary admin and editable auth claims are insufficient', () => {
  for (const path of paths) {
    assert.equal(canAccessProtectedPathForProfile(path, profile('federation', {is_super_admin:true})), true);
    assert.equal(canAccessProtectedPathForProfile(path, profile('federation', {is_admin:true})), false);
    assert.equal(resolveRedirect(path, user, profile('club', {is_admin:true}), '', known), '/admin-control-panel');
  }
});
test('missing, inactive, pending-profile and independent organizer cannot score', () => {
  for (const p of [null, {}, profile('arbitre',{is_active:false}), profile('arbitre',{is_active:null}), profile('arbitre',{is_independent_organizer:true}), profile('federation',{is_super_admin:true,is_active:false})]) {
    assert.equal(canEnterMatchScores(p), false);
  }
  assert.equal(resolveRedirect(paths[0], user, null, '', known), '/complete-profile');
  assert.equal(resolveRedirect(paths[0], null, null, '?competition=test', known), '/sign-up-login-screen?redirect=%2Ftatami-scoring%3Fcompetition%3Dtest');
});
test('score paths match only exact routes and subpaths; supervision and scheduling remain available', () => {
  assert.equal(isScoreEntryPath('/tatami-scoring/'), true);
  assert.equal(isScoreEntryPath('/tatami-scoring/child'), true);
  assert.equal(isScoreEntryPath('/tatami-scoring-overview'), false);
  for (const role of ['federation','ligue']) for (const path of ['/pss-interface','/staff-tatami-dashboard','/competition-command-center','/results-publication-gate','/bracket-generator','/live-tatami-dashboard','/realtime-tatami-monitor']) {
    assert.equal(isScoreEntryPath(path), false);
    assert.equal(canAccessProtectedPathForProfile(path,profile(role)),true);
  }
});
test('tatami permissions preserve supervision but never grant federation or league write access', () => {
  const scope = { competitionId:'fixture', assignedTatamiNumbers:[2] };
  for (const role of ['federation','ligue']) {
    const p = getArbiterModulePermissions(role,false,scope,2);
    assert.equal(p.canReadTatamiScores,true);
    assert.equal(p.canViewTatamiSchedule,true);
    assert.equal(p.canSubmitTatamiScores,false);
    assert.equal(p.canManageAllTatamiScores,false);
    assert.equal(getPermissions(role,false).canScoreMatches,false);
  }
  assert.equal(getArbiterModulePermissions('arbitre',false,scope,2).canSubmitTatamiScores,true);
  assert.equal(getArbiterModulePermissions('arbitre',false,scope,3).canSubmitTatamiScores,false);
  assert.equal(getArbiterModulePermissions('arbitre',false,null,2).canSubmitTatamiScores,false);
  assert.equal(getArbiterModulePermissions('federation',true,null,2).canManageAllTatamiScores,true);
});
test('role onboarding never sends non-score roles to a score-entry page', () => {
  for (const [role, guide] of Object.entries(ROLE_GETTING_STARTED)) {
    if (role === 'arbitre' || role === 'super_admin') continue;
    for (const step of guide.steps) assert.equal(isScoreEntryPath(step.href),false,role+': '+step.href);
  }
});

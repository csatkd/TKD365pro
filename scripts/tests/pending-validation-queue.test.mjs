import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  findDuplicateGradeIds,
  findDuplicateRegistrationIds,
  getQueuePriority,
  getRegistrationReviewIssues,
  getValidationQueueAccess,
} from '../../artifacts/tkd365pro/src/lib/pendingValidationQueue.ts';
import { canAccessProtectedPathForProfile } from '../../artifacts/tkd365pro/src/lib/routeAccess.ts';

test('queue access is restricted to active users with an authorized scope', () => {
  assert.equal(getValidationQueueAccess(null).authorized, false);
  assert.equal(getValidationQueueAccess({ role: 'federation', isActive: false }).authorized, false);
  assert.equal(getValidationQueueAccess({ role: 'athlete', isActive: true }).authorized, false);

  const club = getValidationQueueAccess({ role: 'club', clubId: 'club-1', isActive: true });
  assert.equal(club.authorized, true);
  assert.equal(club.clubId, 'club-1');
  assert.equal(club.canReadRegistrations, true);
  assert.equal(club.canReadGrades, true);
  assert.equal(club.canReadPayments, false);
  assert.equal(club.canReadClubEvents, true);

  const coach = getValidationQueueAccess({ role: 'coach', clubId: 'club-2', isActive: true });
  assert.equal(coach.clubId, 'club-2');
  assert.equal(coach.canReadClubEvents, false);
  assert.equal(getValidationQueueAccess({ role: 'coach', isActive: true }).authorized, false);

  const federation = getValidationQueueAccess({ role: 'federation', isActive: true });
  assert.equal(federation.clubId, null);
  assert.equal(federation.canReadPayments, true);
  assert.equal(federation.canReadCompetitionWorkflow, true);
  assert.equal(federation.canReadClubEvents, false);
  const maitre = getValidationQueueAccess({ role: 'maitre', isActive: true });
  assert.equal(maitre.canReadPayments, false);
  assert.equal(maitre.canReadCompetitionWorkflow, false);
});

test('registration checks flag missing documents, rejected documents, and inconsistent states', () => {
  const issues = getRegistrationReviewIssues({
    id: 'entry-1',
    athlete_id: 'athlete-1',
    competition_id: 'competition-1',
    discipline: 'kyorugi',
    category_name: 'Senior',
    weight_category: null,
    entry_status: 'approved',
    admin_approval_status: 'pending',
    licence_url: 'license.pdf',
    licence_status: 'approved',
    medical_cert_url: null,
    medical_cert_status: null,
    payment_proof_url: 'receipt.pdf',
    payment_proof_status: 'rejected',
  });
  assert.deepEqual(issues, [
    'Certificat médical manquant',
    'Preuve de paiement rejetée',
    'Statut incohérent : entrée approuvée, demande encore en attente',
  ]);
});

test('duplicate checks identify candidates without conflating distinct categories', () => {
  const registrations = [
    { id: 'r1', athlete_id: 'a1', competition_id: 'c1', discipline: 'Kyorugi', category_name: 'Senior', weight_category: null },
    { id: 'r2', athlete_id: 'a1', competition_id: 'c1', discipline: 'kyorugi', category_name: 'Senior', weight_category: null },
    { id: 'r3', athlete_id: 'a1', competition_id: 'c1', discipline: 'kyorugi', category_name: 'Junior', weight_category: null },
  ];
  assert.deepEqual([...findDuplicateRegistrationIds(registrations)].sort(), ['r1', 'r2']);

  const grades = [
    { id: 'g1', athlete_id: 'a1', target_belt: '1dan', rejected_at: null },
    { id: 'g2', athlete_id: 'a1', target_belt: '1dan', rejected_at: null },
    { id: 'g3', athlete_id: 'a1', target_belt: '2dan', rejected_at: null },
    { id: 'g4', athlete_id: 'a1', target_belt: '1dan', rejected_at: '2026-12-01' },
  ];
  assert.deepEqual([...findDuplicateGradeIds(grades)].sort(), ['g1', 'g2']);
});

test('queue age yields explainable priority bands and tolerates bad dates', () => {
  const now = Date.parse('2026-12-25T12:00:00Z');
  assert.equal(getQueuePriority('2026-12-25T11:00:00Z', now), 'normal');
  assert.equal(getQueuePriority('2026-12-22T12:00:00Z', now), 'high');
  assert.equal(getQueuePriority('2026-12-18T12:00:00Z', now), 'urgent');
  assert.equal(getQueuePriority('not-a-date', now), 'normal');
  assert.equal(getQueuePriority(null, now), 'normal');
});

test('only the club-scoped coach and staff roles can reach the protected queue route', () => {
  const route = '/validation-centralisee';
  assert.equal(canAccessProtectedPathForProfile(route, { role: 'coach', is_active: true }), true);
  assert.equal(canAccessProtectedPathForProfile(route, { role: 'club', is_active: true }), true);
  assert.equal(canAccessProtectedPathForProfile(route, { role: 'federation', is_active: true }), true);
  assert.equal(canAccessProtectedPathForProfile(route, { role: 'athlete', is_active: true }), false);

  const page = readFileSync(new URL('../../artifacts/tkd365pro/src/app/validation-centralisee/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /\.eq\('athlete\.club_id', access\.clubId\)/);
  assert.match(page, /\.eq\('club_id', access\.clubId\)/);
  assert.match(page, /if \(access\.canReadPayments\)/);
  assert.match(page, /if \(access\.canReadCompetitionWorkflow\)/);
});

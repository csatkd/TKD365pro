import assert from 'node:assert/strict';
import test from 'node:test';
import { generateClubMemberBadgeHTML } from '../../artifacts/tkd365pro/src/lib/clubMemberBadgeDocuments.ts';

const design = {
  background_color: '#F8FAFC',
  accent_color: '#0F766E',
  header_text: 'CARTE DU CLUB',
  footer_text: 'Accès réservé aux membres',
};

const member = {
  full_name: 'Aïcha Koné',
  role: 'Membre du club',
  club_name: 'Club Abidjan',
  club_logo_url: null,
  member_status: 'actif',
  license_no: 'CI-2026-018',
  belt_grade: 'Ceinture rouge',
  joined_at: '2026-01-05',
  qr_token: '00000000-0000-4000-8000-000000000001',
};

test('club member badge prints two A6 faces with a QR on the reverse', () => {
  const html = generateClubMemberBadgeHTML(design, member);
  assert.match(html, /@page \{ size: 105mm 148mm; margin: 0; \}/);
  assert.equal((html.match(/class="face /g) || []).length, 2);
  assert.match(html, /aria-label="Recto du badge membre"/);
  assert.match(html, /aria-label="Verso du badge membre"/);
  assert.match(html, /aria-label="QR de vérification du membre"/);
  assert.match(html, /<svg/);
  assert.match(html, /Aïcha Koné/);
  assert.match(html, /05 janvier 2026/);
  assert.match(html, /Club Abidjan/);
});

test('club member badge safely escapes names and rejects injected colors', () => {
  const html = generateClubMemberBadgeHTML(
    { ...design, accent_color: '#123456; background:url(javascript:alert(1))' },
    { ...member, full_name: '<script>alert(1)</script>', club_name: 'Club <img src=x>' },
  );
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.doesNotMatch(html, /Club <img src=x>/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /background: #1e3a5f;/);
});

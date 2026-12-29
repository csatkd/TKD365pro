import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  makePrivateReference, parsePrivateReference, legacyDocumentLocator, signPrivateReference,
  fetchPrivateBlob, isPrivateImageReference, validateDocumentFile, SIGNED_DOCUMENT_SECONDS,
} from '../../artifacts/tkd365pro/src/lib/privateDocumentReference.ts';

const origin = 'https://fixture.invalid';
const allowed = ['athlete-files'];
const key = 'athletes/test/certs/certificat été.pdf';
const durable = makePrivateReference('athlete-files', key);
const legacy = legacyDocumentLocator('athlete-files', key, origin);
const signed = legacy.replace('/public/', '/sign/') + '?token=synthetic';
function client({ session = true, result = signed, error = null } = {}) {
  const calls = [];
  return { calls,
    auth: { getSession: async () => ({ data: { session: session ? {} : null }, error: null }) },
    storage: { from: bucket => ({
      createSignedUrl: async (path, seconds) => { calls.push([bucket, path, seconds]); return { data: { signedUrl: result }, error }; },
    }) },
  };
}

test('durable, public-shaped legacy and expired signed locators resolve to the same exact key', () => {
  for (const value of [durable, legacy, signed]) {
    assert.deepEqual(parsePrivateReference(value, allowed, origin), { bucket: 'athlete-files', key });
  }
  assert.doesNotMatch(durable, /token/);
});

test('path traversal, malformed and nested encodings, foreign origin and wrong bucket fail closed', () => {
  const bad = [
    'storage://athlete-files/../secret.pdf', 'storage://athlete-files/a/%2e%2e/b',
    'storage://athlete-files/a%2Fb', 'storage://athlete-files/a%5cb', 'storage://athlete-files/a%252fb',
    'storage://athlete-files/a//b', 'storage://athlete-files/a%00b', 'storage://athlete-files/a?token=x',
    'storage://athlete-files/a%ZZ', 'storage://id-photos/a.png',
    legacy.replace(origin,'https://evil.invalid'), legacy.replace(origin,'https://user@fixture.invalid'),
    origin + '/storage/v1/object/public/athlete-files/a/../b',
    'javascript:alert(1)', '//fixture.invalid/a', 'https://fixture.invalid/other/a.pdf',
  ];
  for (const value of bad) assert.throws(() => parsePrivateReference(value, allowed, origin), value);
});

test('each consultation generates a fresh short-lived signature with the same key', async () => {
  const c = client();
  assert.equal(await signPrivateReference(c, legacy, allowed, origin), signed);
  assert.equal(await signPrivateReference(c, signed, allowed, origin), signed);
  assert.deepEqual(c.calls, Array(2).fill(['athlete-files', key, SIGNED_DOCUMENT_SECONDS]));
  assert.equal(SIGNED_DOCUMENT_SECONDS, 120);
});

test('no signature request for offline, anonymous or invalid locator', async () => {
  const anonymous = client({session:false});
  await assert.rejects(signPrivateReference(anonymous, legacy, allowed, origin));
  assert.equal(anonymous.calls.length, 0);
  const c = client();
  await assert.rejects(signPrivateReference(c, durable, allowed, origin, false));
  await assert.rejects(signPrivateReference(c, 'https://other.invalid/a', allowed, origin));
  assert.equal(c.calls.length, 0);
});

test('rejects denied, unsigned, cross-origin, wrong-key and tokenless signer responses', async () => {
  for (const result of [legacy, signed.replace(origin,'https://evil.invalid'), signed.replace('certificat','another'), signed.split('?')[0], signed+'&token=other']) {
    await assert.rejects(signPrivateReference(client({result}), legacy, allowed, origin));
  }
  await assert.rejects(signPrivateReference(client({error:{message:'denied'}}), legacy, allowed, origin));
});

test('downloads require a successful signed fetch with no browser cache, redirects or referrer', async () => {
  const c = client();
  let calls = 0;
  const result = await fetchPrivateBlob(c, durable, allowed, origin, true, async (url, options) => {
    calls++;
    assert.equal(url, signed);
    assert.deepEqual(options, {cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
    return new Response('synthetic');
  });
  assert.equal(await result.text(), 'synthetic');
  assert.equal(calls, 1);
  await assert.rejects(fetchPrivateBlob(c, durable, allowed, origin, true, async () => new Response('forbidden',{status:403})));
  await assert.rejects(fetchPrivateBlob(client({error:{}}), durable, allowed, origin, true, async () => { assert.fail('public fallback'); }));
});

test('photo and document signature validation rejects spoofed formats, SVG, executable and oversized files', async () => {
  const file = (name, type, content) => new File([content], name, {type});
  assert.equal(await validateDocumentFile(file('scan.PDF','application/pdf','%PDF-1.4'), 'certificate'),'pdf');
  assert.equal(await validateDocumentFile(file('photo.jpg','image/jpeg',new Uint8Array([255,216,255,0])), 'photo'),'jpg');
  assert.equal(await validateDocumentFile(file('table.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',new Uint8Array([80,75,3,4])), 'club'),'xlsx');
  await assert.rejects(validateDocumentFile(file('x.jpg','image/jpeg','<html>'), 'photo'));
  await assert.rejects(validateDocumentFile(file('x.svg','image/svg+xml','<svg>'), 'photo'));
  await assert.rejects(validateDocumentFile(file('x.exe','application/octet-stream','%PDF-'), 'club'));
  await assert.rejects(validateDocumentFile(file('x.pdf','image/png','%PDF-'), 'certificate'));
  await assert.rejects(validateDocumentFile(file('x.pdf','application/pdf',''), 'certificate'));
  await assert.rejects(validateDocumentFile(file('x.png','image/png',new Uint8Array(5*1024*1024+1)), 'photo'));
});

test('shared photo detection preserves public club and league logos but not personal storage objects', () => {
  assert.equal(isPrivateImageReference(origin + '/storage/v1/object/public/id-photos/club-logos/logo.png'), false);
  assert.equal(isPrivateImageReference(origin + '/storage/v1/object/public/id-photos/league-logos/logo.png'), false);
  assert.equal(isPrivateImageReference('/assets/images/logo.png'), false);
  assert.equal(isPrivateImageReference(origin + '/storage/v1/object/public/id-photos/avatars/member.png'), true);
  assert.equal(isPrivateImageReference(legacy), true);
});

test('migrated screens no longer fetch or link stored public document URLs directly', () => {
  const root = new URL('../../artifacts/tkd365pro/src/', import.meta.url);
  for (const path of ['app/athlete-profile/page.tsx','app/athlete-portal/page.tsx','app/club-documents/page.tsx','app/user-profile/page.tsx']) {
    const source = readFileSync(new URL(path, root),'utf8');
    assert.doesNotMatch(source, /\.getPublicUrl\(|fetch\(cert\.url\)|href=\{(?:cert\.url|doc\.file_url)\}|window\.open\(cert\.url/);
    assert.match(source, /documentLocator|downloadDocument/);
  }
  assert.match(readFileSync(new URL('../../artifacts/tkd365pro/public/sw.js', import.meta.url),'utf8'), /['"]\/storage\/v1\/['"]/);
});

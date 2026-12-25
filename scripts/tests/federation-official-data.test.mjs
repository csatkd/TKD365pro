import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCommunes, parseFees } from '../../artifacts/tkd365pro/src/lib/federationOfficialData.ts';

test('fees keep whole FCFA amounts and reject ambiguous or duplicate lines', () => {
  assert.deepEqual(parseFees([{ label: ' Catégorie A ', amount: '12 500' }, { label: '', amount: '' }]),
    { rows: [{ label: 'Catégorie A', amount: 12500 }], errors: [] });
  const bad = parseFees([
    { label: 'A', amount: '10,5' }, { label: 'a', amount: '1' }, { label: '', amount: '5' },
    { label: 'B', amount: '-1' }, { label: 'C', amount: '' },
  ]);
  assert.equal(bad.rows.length, 0);
  assert.equal(bad.errors.length, 5);
});

test('commune list accepts spreadsheet paste and reports bad lines', () => {
  assert.deepEqual(parseCommunes('Commune;Région\nAlpha;Nord\r\nBêta\tSud\n'),
    { rows: [{ commune: 'Alpha', region: 'Nord' }, { commune: 'Bêta', region: 'Sud' }], errors: [] });
  const bad = parseCommunes('Alpha;Nord\nalpha;Sud\nGamma\nDelta;Est;x');
  assert.equal(bad.rows.length, 1);
  assert.equal(bad.errors.length, 3);
});

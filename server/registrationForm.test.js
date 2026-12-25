import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterPublicCustomFields,
  getDefaultRegistrationFormConfig,
  normalizeRegistrationFormConfig,
  validatePlayerRegistrationSubmission,
} from './registrationForm.js';

test('default registration form enforces standard required fields', () => {
  const def = getDefaultRegistrationFormConfig();
  const missingPhoto = validatePlayerRegistrationSubmission(def, {
    name: 'Test',
    phone: '+919876543210',
    category: 'BATTER',
    jersey_size: 'Medium',
    jersey_number: '7',
  });
  assert.equal(missingPhoto.ok, false);
  assert.match(missingPhoto.error, /Player Image/i);
});

test('customizing standard field requirements allows optional photo and requires place', () => {
  const cfg = normalizeRegistrationFormConfig({
    standardFields: {
      photo_url: { enabled: true, required: false, label: 'Photo' },
      place: { enabled: true, required: true, label: 'Home Town' },
      jersey_number: { enabled: false, required: false, label: 'Jersey No.' },
    },
  });

  const missingPlace = validatePlayerRegistrationSubmission(cfg, {
    name: 'Arjun',
    phone: '+919876543210',
    category: 'BATTER',
    jersey_size: 'Large',
  });
  assert.equal(missingPlace.ok, false);
  assert.match(missingPlace.error, /Home Town/i);

  const validRes = validatePlayerRegistrationSubmission(cfg, {
    name: 'Arjun',
    phone: '+919876543210',
    place: 'Kochi',
    category: 'BATTER',
    jersey_size: 'Large',
  });
  assert.equal(validRes.ok, true);
  assert.equal(validRes.values.photoUrl, '');
  assert.equal(validRes.values.jerseyNumber, '');
});

test('custom fields validate select, number, checkbox, and filter public visibility', () => {
  const cfg = normalizeRegistrationFormConfig({
    standardFields: {
      photo_url: { enabled: false, required: false },
      jersey_number: { enabled: false, required: false },
    },
    customFields: [
      { id: 'bat', label: 'Batting Hand', type: 'select', required: true, options: ['Right', 'Left'], publicVisible: true },
      { id: 'age', label: 'Age', type: 'number', required: true, publicVisible: true },
      { id: 'terms', label: 'Agree Rules', type: 'checkbox', required: true, publicVisible: false },
    ],
  });

  const badSelect = validatePlayerRegistrationSubmission(cfg, {
    name: 'Rahul',
    phone: '+919876543211',
    category: 'BOWLER',
    jersey_size: 'Medium',
    custom_fields: { bat: 'Invalid', age: '22', terms: true },
  });
  assert.equal(badSelect.ok, false);

  const unchecked = validatePlayerRegistrationSubmission(cfg, {
    name: 'Rahul',
    phone: '+919876543211',
    category: 'BOWLER',
    jersey_size: 'Medium',
    custom_fields: { bat: 'Right', age: '22', terms: false },
  });
  assert.equal(unchecked.ok, false);

  const okRes = validatePlayerRegistrationSubmission(cfg, {
    name: 'Rahul',
    phone: '+919876543211',
    category: 'BOWLER',
    jersey_size: 'Medium',
    custom_fields: { bat: 'Left', age: '24', terms: true },
  });
  assert.equal(okRes.ok, true);
  assert.deepEqual(okRes.customFields, { bat: 'Left', age: '24', terms: true });

  const pubOnly = filterPublicCustomFields(okRes.customFields, cfg);
  assert.deepEqual(pubOnly, { bat: 'Left', age: '24' });
});

test('jersey_size supports LETTERS (S..XXXL) and NUMERIC (36..48) sizeMode options', () => {
  const lettersCfg = normalizeRegistrationFormConfig({
    standardFields: {
      photo_url: { enabled: false, required: false },
      jersey_size: { enabled: true, required: true, sizeMode: 'LETTERS' },
    },
  });
  const okLetter = validatePlayerRegistrationSubmission(lettersCfg, {
    name: 'Virat',
    phone: '+919876543210',
    category: 'BATTER',
    jersey_size: 'xl',
    jersey_number: '18',
  });
  assert.equal(okLetter.ok, true);
  assert.equal(okLetter.values.jerseySize, 'XL');

  const badNumericInLetters = validatePlayerRegistrationSubmission(lettersCfg, {
    name: 'Virat',
    phone: '+919876543210',
    category: 'BATTER',
    jersey_size: '40',
    jersey_number: '18',
  });
  assert.equal(badNumericInLetters.ok, false);

  const numericCfg = normalizeRegistrationFormConfig({
    standardFields: {
      photo_url: { enabled: false, required: false },
      jersey_size: { enabled: true, required: true, sizeMode: 'NUMERIC' },
    },
  });
  for (const numSize of ['36', '38', '40', '42', '44', '46', '48']) {
    const okNum = validatePlayerRegistrationSubmission(numericCfg, {
      name: 'Rohit',
      phone: '+919876543210',
      category: 'BATTER',
      jersey_size: numSize,
      jersey_number: '45',
    });
    assert.equal(okNum.ok, true);
    assert.equal(okNum.values.jerseySize, numSize);
  }

  const badLetterInNumeric = validatePlayerRegistrationSubmission(numericCfg, {
    name: 'Rohit',
    phone: '+919876543210',
    category: 'BATTER',
    jersey_size: 'M',
    jersey_number: '45',
  });
  assert.equal(badLetterInNumeric.ok, false);
});

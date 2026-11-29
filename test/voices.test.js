import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestVoice, isNatural, SARVAM_VOICES } from '../public/js/voices.js';
import { LANG_ORDER } from '../public/js/i18n.js';

const V = (name, lang, localService = true) => ({ name, lang, localService });

test('a natural Marathi voice is chosen over a robotic one', () => {
  const voices = [V('Google US English', 'en-US'), V('Microsoft Manohar Online (Natural) - Marathi (India)', 'mr-IN', false),
    V('Microsoft Aarohi Online (Natural) - Marathi (India)', 'mr-IN', false), V('Marathi basic', 'mr-IN')];
  const r = bestVoice(voices, 'mr');
  assert.match(r.voice.name, /Aarohi/);
  assert.equal(r.fallback, false);
  assert.ok(isNatural(r.voice));
});

test('with no Marathi voice, Marathi is read by a Hindi voice, never an English one', () => {
  const voices = [V('Microsoft David - English (United States)', 'en-US'), V('Google हिन्दी', 'hi-IN', false)];
  const r = bestVoice(voices, 'mr');
  assert.equal(r.voice.lang, 'hi-IN');
  assert.equal(r.fallback, true);
});

test('Indian English is preferred for English', () => {
  const voices = [V('Google US English', 'en-US', false), V('Microsoft Neerja Online (Natural) - English (India)', 'en-IN', false)];
  assert.match(bestVoice(voices, 'en').voice.name, /Neerja/);
});

test('every language has a Sarvam voice', () => {
  for (const c of LANG_ORDER) assert.ok(SARVAM_VOICES[c] && SARVAM_VOICES[c].speaker, c);
});

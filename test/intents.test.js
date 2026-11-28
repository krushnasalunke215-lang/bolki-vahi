import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isYes, isNo, attendance, command, amountAnswer, matchMember } from '../public/js/intents.js';
import { polite } from '../public/js/i18n.js';

const members = ['सुनीता पाटील', 'मीना जाधव', 'शांता कदम', 'लता शिंदे', 'रेखा पवार', 'सविता माने', 'कमल गायकवाड', 'सुमन मोरे',
  'अनिता साळुंखे', 'मंगल चव्हाण', 'पुष्पा देशमुख', 'उषा भोसले'].map((name, i) => ({ id: 'm' + i, name }));

test('yes and no', () => {
  for (const y of ['हो', 'होय', 'हो बरोबर', 'बरोबर आहे', 'हाँ', 'ठीक आहे', 'ok', 'मंजूर', 'हो ना']) assert.ok(isYes(y), y);
  for (const n of ['नाही', 'नको', 'नहीं', 'चूक आहे', 'no', 'नाही नाही']) { assert.ok(isNo(n), n); assert.ok(!isYes(n), n); }
  assert.ok(!isYes('दोनशे'));
});

test('attendance answers', () => {
  assert.equal(attendance('हजर'), 'present');
  assert.equal(attendance('हो आहे'), 'present');
  assert.equal(attendance('हाजिर'), 'present');
  assert.equal(attendance('नाही'), 'absent');
  assert.equal(attendance('गैरहजर'), 'absent');
  assert.equal(attendance('ती आली नाही'), 'absent');
  assert.equal(attendance('काय'), null);
});

test('commands', () => {
  assert.equal(command('पुढे'), 'next');
  assert.equal(command('मागे'), 'back');
  assert.equal(command('पुन्हा सांगा'), 'repeat');
  assert.equal(command('थांबा'), 'pause');
  assert.equal(command('बैठक संपली'), 'end');
  assert.equal(command('बैठक सुरू करा'), 'start');
  assert.equal(command('दोनशे'), null);
});

test('amount answers, including "as usual" and "nothing"', () => {
  assert.equal(amountAnswer('दोनशे', 200), 200);
  assert.equal(amountAnswer('नेहमीप्रमाणे', 200), 200);
  assert.equal(amountAnswer('काही नाही', 200), 0);
  assert.equal(amountAnswer('हो', 200), null);
});

test('spoken names find the right member', () => {
  const find = t => (matchMember(t, members).member || {}).name;
  assert.equal(find('सुनीता'), 'सुनीता पाटील');
  assert.equal(find('सुनिता'), 'सुनीता पाटील'); // short i from the speech engine
  assert.equal(find('सुनीताताई'), 'सुनीता पाटील');
  assert.equal(find('मीनाताईंना पाच हजार'), 'मीना जाधव');
  assert.equal(find('मीना पाटील पाच हजार'), 'मीना जाधव');
  assert.equal(find('कमल गायकवाड'), 'कमल गायकवाड');
  assert.equal(find('अनिता साळुंके'), 'अनिता साळुंखे');
  assert.equal(find('उषा'), 'उषा भोसले');
  assert.equal(find('रमेश'), undefined);
});

test('close names are flagged so the app asks', () => {
  const two = [{ id: 'a', name: 'सुनीता पाटील' }, { id: 'b', name: 'सुनिता पवार' }];
  const r = matchMember('सुनीता', two);
  assert.ok(r.ambiguous);
  assert.equal(matchMember('सुनीता पवार', two).member.id, 'b');
});

test('polite address', () => {
  assert.equal(polite('mr', 'सुनीता पाटील'), 'सुनीताताई');
  assert.equal(polite('hi', 'सुनीता शर्मा'), 'सुनीता जी');
  assert.equal(polite('gu', 'સુનીતા પટેલ'), 'સુનીતાબેન');
});

test('"हजार" heard for "हजर" still marks her present, but "नाही" never does', () => {
  assert.equal(attendance('हजार'), 'present');
  assert.equal(attendance('नाही'), 'absent');
});

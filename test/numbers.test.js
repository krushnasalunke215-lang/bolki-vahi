import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAmount, toMarathiWords, rupees } from '../public/js/numbers.js';

// [what was heard, rupees expected]
const CASES = [
  // digits as speech engines write them
  ['200', 200], ['२००', 200], ['₹200', 200], ['200 रुपये', 200], ['1,500', 1500], ['१,५००', 1500],
  ['5000रु', 5000], ['rs 300', 300], ['₹ 2,500/-', 2500], ['2.5 हजार', 2500], ['1,00,000', 100000],
  // Marathi words
  ['दोनशे', 200], ['दोनशे रुपये', 200], ['दोनशें', 200], ['दोन शे', 200], ['शंभर', 100], ['एकशे', 100],
  ['एकशे वीस', 120], ['दीडशे', 150], ['अडीचशे', 250], ['साडेतीनशे', 350], ['साडे तीनशे', 350],
  ['पावणेदोनशे', 175], ['सव्वाशे', 125], ['पाचशे पन्नास', 550], ['तीनशे साठ', 360], ['पंधराशे', 1500],
  ['पंचवीसशे', 2500], ['हजार', 1000], ['एक हजार', 1000], ['दीड हजार', 1500], ['अडीच हजार', 2500],
  ['साडेतीन हजार', 3500], ['दोन हजार पाचशे', 2500], ['दोन हजार पाचशे पन्नास', 2550], ['पाच हजार', 5000],
  ['दहा हजार', 10000], ['बारा हजार', 12000], ['एक लाख', 100000], ['पन्नास', 50], ['पंचाहत्तर', 75],
  ['सत्तावीस', 27], ['एक्याण्णव', 91], ['नव्व्याण्णव', 99], ['नऊशे', 900],
  // Hindi words
  ['दो सौ', 200], ['ढाई सौ', 250], ['डेढ़ सौ', 150], ['साढ़े तीन सौ', 350], ['पाँच सौ', 500], ['दो हज़ार', 2000],
  ['सवा सौ', 125], ['पौने दो सौ', 175], ['डेढ़ हज़ार', 1500], ['पच्चीस', 25],
  // English and mixed
  ['two hundred', 200], ['two fifty', 250], ['two hundred and fifty', 250], ['five thousand', 5000],
  ['fifteen hundred', 1500], ['twenty five', 25], ['दोनशे rupees', 200],
  // amounts inside sentences
  ['मी आज दोनशे रुपये भरले', 200], ['बचत ३०० रुपये', 300], ['मीना पाटील पाच हजार', 5000],
  ['सौ सुनीता पाटील पाच हजार', 5000], ['हो दोनशे', 200],
  // other Indian languages: digits in their own scripts, and simple number words
  ['২০০ টাকা', 200], ['௨௦௦', 200], ['౫౦౦ రూపాయలు', 500], ['೧೦೦೦', 1000], ['૨૫૦', 250], ['൩൦൦', 300], ['੪੦੦ ਰੁਪਏ', 400], ['୫୦୦ ଟଙ୍କା', 500],
  ['200 ரூபாய்', 200], ['ஐந்து ஆயிரம்', 5000], ['రెండు వందలు', 200], ['ಎರಡು ಸಾವಿರ', 2000], ['ત્રણસો', 300], ['બસો', 200],
  ['তিনশো', 300], ['ਦੋ ਸੌ', 200], ['ପାଞ୍ଚ ଶହ', 500], ['അഞ്ച് ആയിരം', 5000], ['நூறு', 100],
  // no amount
  ['নয়', null], ['ಇಲ್ಲ', null],
  ['नाही', null], ['हो', null], ['', null], ['सुनीता पाटील', null], ['पुढे', null],
];

test(`parseAmount reads ${CASES.length} spoken amounts`, () => {
  const wrong = [];
  for (const [heard, want] of CASES) {
    const got = parseAmount(heard);
    if (got !== want) wrong.push(`"${heard}" -> ${got}, expected ${want}`);
  }
  assert.deepEqual(wrong, []);
});

test('there are at least 40 amount phrases', () => {
  assert.ok(CASES.filter(c => c[1] !== null).length >= 40);
});

test('toMarathiWords says amounts the way people say them', () => {
  assert.equal(toMarathiWords(0), 'शून्य');
  assert.equal(toMarathiWords(100), 'शंभर');
  assert.equal(toMarathiWords(200), 'दोनशे');
  assert.equal(toMarathiWords(250), 'दोनशे पन्नास');
  assert.equal(toMarathiWords(120), 'एकशे वीस');
  assert.equal(toMarathiWords(1500), 'एक हजार पाचशे');
  assert.equal(toMarathiWords(5000), 'पाच हजार');
  assert.equal(toMarathiWords(11425), 'अकरा हजार चारशे पंचवीस');
  assert.equal(toMarathiWords(150000), 'एक लाख पन्नास हजार');
});

test('every word the app says can be read back as the same number', () => {
  for (const n of [1, 9, 45, 99, 100, 175, 200, 999, 1000, 1500, 2550, 9999, 12345, 99999, 250000]) {
    assert.equal(parseAmount(toMarathiWords(n)), n, `round trip ${n}`);
  }
});

test('rupees uses Indian grouping', () => {
  assert.equal(rupees(150000), '₹1,50,000');
  assert.equal(rupees(200), '₹200');
});

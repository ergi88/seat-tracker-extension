/* Run with:  node --test tests/ */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const SK = require('../core/util.js');
const split = (t, o) => SK.util.splitEventTitle(t, Object.assign({ now: Date.parse('2026-10-11T12:00:00Z') }, o));

test('eBileta: month first, time in the same part, venue in capitals', () => {
  assert.deepEqual(split('Shqiperi - Finlande - November 12, 2026, 8:45 PM - Air Albania Stadium'),
    { name: 'Shqiperi - Finlande', date: '2026-11-12', time: '20:45', venue: 'Air Albania Stadium' });
  assert.deepEqual(split('Kosova - Republika e Irlandes - September 24, 2026, 8:45 PM - FADIL VOKRRI STADIUM'),
    { name: 'Kosova - Republika e Irlandes', date: '2026-09-24', time: '20:45', venue: 'Fadil Vokrri Stadium' });
});

test('Posttick: date and time in parts of their own', () => {
  assert.deepEqual(split('Max Amini - 27.11.2026 - 9:30 PM - Pallati i Kongreseve, Tirana'),
    { name: 'Max Amini', date: '2026-11-27', time: '21:30', venue: 'Pallati i Kongreseve, Tirana' });
  assert.deepEqual(split('Max Amini - 11.12.2026 - 7:00 PM - Lutfi Kirdar ICEC - Istanbul - Turkey'),
    { name: 'Max Amini', date: '2026-12-11', time: '19:00', venue: 'Lutfi Kirdar ICEC, Istanbul, Turkey' });
});

test('Posttick\'s newer pages: the date month first, the time from the page', () => {
  const ISTANBUL = 'Max Amini - 12/15/2026 - Istanbul - Turkey';
  assert.deepEqual(split(ISTANBUL), { name: 'Max Amini', date: '2026-12-15', time: '', venue: 'Istanbul, Turkey' });
  assert.deepEqual(split(ISTANBUL, { date: '2026-12-15 19:30' }),
    { name: 'Max Amini', date: '2026-12-15', time: '19:30', venue: 'Istanbul, Turkey' });
  /* 12/11/2026 reads both ways: the date the page states wins */
  assert.deepEqual(split('Max Amini - 12/11/2026 - Istanbul - Turkey', { date: '2026-12-11 22:00' }),
    { name: 'Max Amini', date: '2026-12-11', time: '22:00', venue: 'Istanbul, Turkey' });
  /* with nothing else to go by it stays day first, as it always was */
  assert.equal(split('Max Amini - 12/11/2026 - Istanbul - Turkey').date, '2026-11-12');
  /* a slashed date that can only be day first, and dots, stay day first */
  assert.equal(split('Concert - 15/12/2026').date, '2026-12-15');
  assert.equal(split('Concert - 05.12.2026', { date: '2026-05-12' }).date, '2026-12-05');
  /* a title date that reads one way only still beats the site's */
  assert.equal(split('Max Amini - 27.11.2026 - 9:30 PM', { date: '2026-11-28 20:00' }).date, '2026-11-27');
});

test('eFinity: venue and date share a part; a title without a date stays whole', () => {
  assert.deepEqual(split('SENIDAH - SC Cair, 22.10.2026'), { name: 'SENIDAH', date: '2026-10-22', time: '', venue: 'SC Cair' });
  assert.deepEqual(split('Senidah Cair'), { name: 'Senidah Cair', date: '', time: '', venue: '' });
});

test('Albanian day and month names, and "ora"', () => {
  assert.deepEqual(split('Dua Lipa - E shtunë, 12 Nëntor 2026 ora 20:00 - Sheshi Skënderbej'),
    { name: 'Dua Lipa', date: '2026-11-12', time: '20:00', venue: 'Sheshi Skënderbej' });
});

test('a year in the name is not a date', () => {
  assert.deepEqual(split('Bruno Mars 2026 Tour'), { name: 'Bruno Mars 2026 Tour', date: '', time: '', venue: '' });
});

test('the date and venue the site gives on their own fill what the title lacks', () => {
  assert.deepEqual(split('Kosova - Republika e Irlandes', { date: 'September 24, 2026, 8:45 PM', venue: 'FADIL VOKRRI STADIUM' }),
    { name: 'Kosova - Republika e Irlandes', date: '2026-09-24', time: '20:45', venue: 'Fadil Vokrri Stadium' });
});

test('eventInfo prefers what was saved on the event', () => {
  const saved = { name: 'Saved', date: '2026-01-01', time: '', venue: '' };
  assert.equal(SK.util.eventInfo({ title: 'Other - 02.02.2026', extra: { info: saved } }), saved);
  assert.equal(SK.util.eventInfo({ title: 'Max Amini - 27.11.2026', extra: {} }).name, 'Max Amini');
});

test('the name keeps the site\'s own dashes', () => {
  assert.equal(split('Albania – Serbia - November 14, 2026, 8:45 PM - Air Albania Stadium').name, 'Albania – Serbia');
});

/* ---------------- the 24-hour clock (2026-12-11) ------------------- */

test('to24h: a 12-hour time a site wrote reads on the 24-hour clock, the rest is kept', () => {
  const t = SK.util.to24h;
  assert.equal(t('Shqiperi - Finlande - November 12, 2026, 8:45 PM - Air Albania Stadium'),
    'Shqiperi - Finlande - November 12, 2026, 20:45 - Air Albania Stadium');
  assert.equal(t('Max Amini - 01/04/2027 7:00 PM - Düsseldorf - Germany'), 'Max Amini - 01/04/2027 19:00 - Düsseldorf - Germany');
  assert.equal(t('Sat, 26 Sep • 8:45 PM'), 'Sat, 26 Sep • 20:45');
  assert.equal(t('Tuesday, October 13, 2026, 1:43 PM'), 'Tuesday, October 13, 2026, 13:43');
  assert.equal(t('9 pm'), '21:00');
  assert.equal(t('8:45PM'), '20:45');
  assert.equal(t('12 PM'), '12:00', 'noon');
  assert.equal(t('12 AM'), '00:00', 'midnight');
  assert.equal(t('12:30 a.m.'), '00:30');
  assert.equal(t('7:05 am'), '07:05');
  assert.equal(t('20:45 PM'), '20:45', 'an hour past 12 loses its PM');
  assert.equal(t('0:15 AM'), '00:15');
  assert.equal(t('at 9 PM.'), 'at 21:00.', 'the sentence keeps its full stop');
  for (const same of ['20:45', 'Thu, 15 Oct • 18:45', '27.11.2026', 'Section 2 AMBASADOR', 'Row 101 PM2', '25 PM', '8:65 PM', '2026-12-15 19:30', ''])
    assert.equal(t(same), same, same);
  assert.equal(t(null), '');
  assert.equal(t(undefined), '');
});

test('to24h: what it gives still splits into the same day and time', () => {
  for (const title of ['Shqiperi - Finlande - November 12, 2026, 8:45 PM - Air Albania Stadium',
    'Max Amini - 27.11.2026 - 9:30 PM - Pallati i Kongreseve, Tirana', 'Max Amini - 01/11/2027 5:30 PM - Hamburg - Germany']) {
    const a = split(title), b = split(SK.util.to24h(title));
    assert.deepEqual(b, a, title);
  }
});

test('fmtClock and fmtTime are on the 24-hour clock in any language', () => {
  const at = new Date(2026, 10, 12, 20, 5).getTime();
  assert.equal(SK.util.fmtClock(at), '20:05');
  assert.match(SK.util.fmtTime(at), /20:05/);
  assert.doesNotMatch(SK.util.fmtTime(at), /[AP]M/i);
  assert.equal(new Date(at).toLocaleTimeString('en-US', SK.util.CLOCK), '20:05', 'even where the language says 8:05 PM');
  assert.equal(SK.util.fmtClock(new Date(2026, 10, 12, 0, 30).getTime()), '00:30', 'midnight is 00, not 24');
});

test('readHM: a time typed into a time box, on the 24-hour clock', () => {
  const r = SK.util.readHM;
  for (const [typed, hm] of [['20:45', '20:45'], ['20.45', '20:45'], ['2045', '20:45'], ['945', '09:45'], ['7:05', '07:05'],
    ['20', '20:00'], ['0', '00:00'], ['8pm', '20:00'], ['8:45 PM', '20:45'], [' 23:59 ', '23:59']]) assert.equal(r(typed), hm, typed);
  for (const bad of ['24:00', '7:5', '2460', 'abc', '', null]) assert.equal(r(bad), null, String(bad));
});

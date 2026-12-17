import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toRow } from '../src/dpresults.js';

test('DigitalPool tournament becomes a results row with local date, state, places and payouts', () => {
  const r = toRow({
    id: 176551, slug: 'friday-9-ball', name: 'Friday 9-Ball', timezone: 'America/New_York', start_date_time: '2026-12-12T00:00:00+00:00',
    game_type: 'NINE_BALL', entry_fee: '20', added_money: '', venue: { name: 'Pockets', city: 'Waynesboro', region: 'Pennsylvania' },
    tournament_players_aggregate: { aggregate: { count: 24 } },
    tournament_players: [{ name: 'Ann B', place: '1' }, { name: 'Cal D', place: '2' }, { name: 'Eve F', place: '3' }, { name: 'Gus H', place: '3' }],
    tournament_payouts: [{ place: '1', money: 200 }, { place: '1', money: 200 }, { place: '2', money: null }, { place: '3', money: 40 }]
  });
  assert.equal(r.date, '2026-12-11');           // 7 PM Eastern on the 11th, not the UTC date
  assert.equal(r.state, 'PA');
  assert.equal(r.game, '9-Ball');
  assert.equal(r.entry, '$20');
  assert.equal(r.players, 24);
  assert.deepEqual(JSON.parse(r.places), [
    { place: 1, name: 'Ann B', payout: '$200' }, { place: 2, name: 'Cal D', payout: null },
    { place: 3, name: 'Eve F', payout: '$40' }, { place: 3, name: 'Gus H', payout: '$40' }]);
});

test('tournaments outside the US or without a winner are skipped', () => {
  const base = { id: 1, name: 'X', start_date_time: '2026-12-12T00:00:00Z', tournament_players: [{ name: 'A', place: '1' }] };
  assert.equal(toRow({ ...base, venue: { region: 'British Columbia' } }), null);
  assert.equal(toRow({ ...base, venue: { region: 'Ohio' }, tournament_players: [] }), null);
});

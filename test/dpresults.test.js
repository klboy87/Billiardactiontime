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

test('doubles and team results list every player by full name, and every team tied at a place', async () => {
  const { toRow, entrantName } = await import('../src/dpresults.js');
  const team = (name, players, custom = false) => ({ name, is_custom_name: custom, players: players.map(n => ({ name: n })) });
  assert.equal(entrantName({ name: 'Sam Lopez', team: team('Sam L. & Miguel M.', ['Sam Lopez', 'Miguel Munoz']) }), 'Sam Lopez & Miguel Munoz');
  assert.equal(entrantName({ name: 'Ann', team: team('Chew Crew', ['Ann Lee', 'Bo Diaz', 'Cy Ray'], true) }), 'Chew Crew (Ann Lee, Bo Diaz & Cy Ray)');
  assert.equal(entrantName({ name: 'Mike And Selby', team: null }), 'Mike And Selby');
  const row = toRow({ id: 1, name: 'Scotch Doubles', start_date_time: '2026-12-20T23:00:00Z', timezone: 'America/Detroit', venue: { name: 'Hall', city: 'Flint', region: 'MI' },
    tournament_players: [
      { name: 'A One', place: '1', team_id: 1, team: team('A & B', ['A One', 'B Two']) },
      { name: 'B Two', place: '1', team_id: 1, team: team('A & B', ['A One', 'B Two']) },   // same team listed twice
      { name: 'C', place: '3', team_id: 2, team: team('C & D', ['C Three', 'D Four']) },
      { name: 'E', place: '3', team_id: 3, team: team('E & F', ['E Five', 'F Six']) },
      { name: 'G', place: '3', team_id: 4, team: team('G & H', ['G Seven', 'H Eight']) }],
    tournament_payouts: [] });
  assert.deepEqual(JSON.parse(row.places).map(p => p.place + ':' + p.name), ['1:A One & B Two', '3:C Three & D Four', '3:E Five & F Six', '3:G Seven & H Eight']);
});

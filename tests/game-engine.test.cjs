const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const context = { console, Date, Math, JSON, Error, String, Number, Array, Object };
context.globalThis = context;
vm.runInNewContext(
  fs.readFileSync(path.join(__dirname, '..', 'game-engine.js'), 'utf8'),
  context,
  { filename: 'game-engine.js' }
);
const engine = context.CronicasGameEngine;

function player(id, dex = 10) {
  return { id, name: id, character: { stats: { DES: dex }, hp: 20 } };
}

function roomWithPlayers(count = 2) {
  let state = engine.createGameState('ABC123');
  for (let i = 1; i <= count; i++) state = engine.addPlayer(state, player('p' + i));
  return state;
}

function test(name, fn) {
  try { fn(); process.stdout.write('✓ ' + name + '\n'); }
  catch (error) { process.stderr.write('✗ ' + name + ': ' + error.message + '\n'); process.exitCode = 1; }
}

test('limita a sala a cinco jogadores', () => {
  let state = roomWithPlayers(5);
  assert.throws(() => engine.addPlayer(state, player('p6')), /limite de 5/);
});

test('exploração começa pela ordem de entrada', () => {
  const state = engine.startExploration(roomWithPlayers(3));
  assert.equal(state.currentTurnId, 'p1');
  assert.deepEqual(Array.from(state.turnOrder), ['p1', 'p2', 'p3']);
});

test('impede ação fora da vez e avança após resposta do mestre', () => {
  let state = engine.startExploration(roomWithPlayers(2));
  assert.throws(() => engine.submitExplorationAction(state, 'p2', 'Atacar', 'a1'), /Não é a vez/);
  engine.submitExplorationAction(state, 'p1', 'Investigar', 'a1');
  state = engine.completeExplorationAction(state, 'a1');
  assert.equal(state.currentTurnId, 'p2');
});

test('iniciativa usa D20 mais modificador de Destreza', () => {
  let state = engine.startExploration(roomWithPlayers(2));
  state.players[1].character.stats.DES = 16;
  const rolls = [10, 10, 10];
  let i = 0;
  state = engine.startCombat(state, [{ id: 'e1', name: 'Goblin', dexterity: 10, hp: 8 }], () => rolls[i++]);
  const first = state.combatants[0];
  assert.equal(first.id, 'p2');
  assert.equal(first.initiative, 13);
});

test('combate termina quando todos os inimigos são derrotados', () => {
  let state = engine.startExploration(roomWithPlayers(1));
  state.players[0].character.stats.DES = 14;
  state = engine.startCombat(state, [{ id: 'e1', name: 'Goblin', dexterity: 10, hp: 4 }], () => 10);
  state = engine.completeCombatTurn(state, 'p1', { targetId: 'e1', hpDelta: 4 });
  assert.equal(state.status, 'combat-ended');
  assert.equal(state.currentTurnId, null);
});

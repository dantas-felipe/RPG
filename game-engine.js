/* Crônicas do Mestre v2 — motor determinístico de turnos.
 * Este módulo é independente da interface e não faz chamadas de rede/IA.
 * A autoridade final deverá executá-lo no backend; o cliente só exibe o estado.
 */
(function (root) {
  'use strict';

  const MAX_PLAYERS = 5;
  const PHASES = Object.freeze({ LOBBY: 'lobby', EXPLORATION: 'exploration', COMBAT: 'combat' });

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message);
  }

  function normalizeId(value) {
    return String(value || '').trim();
  }

  function createGameState(roomId) {
    return {
      version: 2,
      roomId: normalizeId(roomId),
      phase: PHASES.LOBBY,
      round: 0,
      players: [],
      turnOrder: [],
      turnIndex: 0,
      currentTurnId: null,
      pendingAction: null,
      combatants: [],
      combatLog: [],
      revision: 0,
      status: 'waiting'
    };
  }

  function addPlayer(state, player) {
    assert(state.phase === PHASES.LOBBY || state.phase === PHASES.EXPLORATION,
      'Não é possível entrar durante o combate.');
    const id = normalizeId(player && player.id);
    assert(id, 'Jogador sem identificador.');
    assert(!state.players.some(p => p.id === id), 'Jogador já está na sala.');
    assert(state.players.length < MAX_PLAYERS, 'A sala já atingiu o limite de 5 jogadores.');
    const safePlayer = {
      id,
      name: String(player.name || 'Aventureiro').slice(0, 24),
      character: clone(player.character || {}),
      connected: true,
      joinedAt: Number(player.joinedAt) || Date.now()
    };
    state.players.push(safePlayer);
    if (state.phase === PHASES.EXPLORATION) {
      state.turnOrder.push(id);
      if (!state.currentTurnId) state.currentTurnId = id;
    }
    state.revision += 1;
    return clone(state);
  }

  function startExploration(state) {
    assert(state.players.length > 0, 'Adicione ao menos um jogador.');
    assert(state.phase === PHASES.LOBBY, 'A exploração já foi iniciada.');
    state.phase = PHASES.EXPLORATION;
    state.status = 'active';
    state.round = 1;
    state.turnOrder = state.players.map(p => p.id);
    state.turnIndex = 0;
    state.currentTurnId = state.turnOrder[0] || null;
    state.revision += 1;
    return clone(state);
  }

  function submitExplorationAction(state, playerId, action, actionId) {
    assert(state.phase === PHASES.EXPLORATION, 'A partida não está em exploração.');
    assert(state.currentTurnId === normalizeId(playerId), 'Não é a vez deste jogador.');
    assert(!state.pendingAction, 'Já existe uma ação sendo processada.');
    const text = String(action || '').trim().slice(0, 500);
    assert(text, 'A ação não pode ficar vazia.');
    state.pendingAction = {
      id: normalizeId(actionId) || `action-${state.revision + 1}`,
      playerId: normalizeId(playerId),
      text,
      status: 'processing'
    };
    state.revision += 1;
    return clone(state.pendingAction);
  }

  // Só deve ser chamado pelo backend depois que o mestre concluir a narração
  // e as alterações mecânicas forem validadas/aplicadas.
  function completeExplorationAction(state, actionId) {
    assert(state.phase === PHASES.EXPLORATION, 'A partida não está em exploração.');
    assert(state.pendingAction && state.pendingAction.id === normalizeId(actionId),
      'A ação informada não é a ação pendente.');
    state.pendingAction = null;
    const activePlayers = state.turnOrder.filter(id =>
      state.players.some(p => p.id === id && p.connected));
    if (!activePlayers.length) {
      state.currentTurnId = null;
      state.status = 'paused';
    } else {
      const currentPosition = activePlayers.indexOf(state.currentTurnId);
      if (currentPosition === -1 || currentPosition === activePlayers.length - 1) {
        state.round += 1;
        state.turnIndex = 0;
      } else {
        state.turnIndex = currentPosition + 1;
      }
      state.currentTurnId = activePlayers[state.turnIndex] || activePlayers[0];
    }
    state.revision += 1;
    return clone(state);
  }

  function setPlayerConnection(state, playerId, connected) {
    const player = state.players.find(p => p.id === normalizeId(playerId));
    assert(player, 'Jogador não encontrado.');
    player.connected = Boolean(connected);
    if (!player.connected && state.phase === PHASES.EXPLORATION &&
        player.id === state.currentTurnId && !state.pendingAction) {
      const active = state.turnOrder.filter(id =>
        state.players.some(p => p.id === id && p.connected));
      if (!active.length) {
        state.currentTurnId = null;
        state.status = 'paused';
      } else {
        const next = active.find(id => state.turnOrder.indexOf(id) > state.turnOrder.indexOf(player.id)) || active[0];
        state.currentTurnId = next;
        state.turnIndex = active.indexOf(next);
      }
    }
    state.revision += 1;
    return clone(state);
  }

  function startCombat(state, enemies, randomInt) {
    assert(state.phase === PHASES.EXPLORATION, 'O combate só pode começar durante a exploração.');
    assert(!state.pendingAction, 'Aguarde a ação atual terminar.');
    const roll = typeof randomInt === 'function'
      ? randomInt
      : max => Math.floor(Math.random() * max) + 1;
    const combatants = state.players.filter(p => p.connected).map(p => ({
      id: p.id,
      name: p.name,
      kind: 'player',
      dexterity: Number(p.character && p.character.stats && p.character.stats.DES) || 10,
      initiativeRoll: roll(20),
      initiative: 0,
      hp: Number(p.character && p.character.hp) || 1,
      active: true
    }));
    (Array.isArray(enemies) ? enemies : []).forEach((enemy, index) => {
      const dex = Number(enemy.dexterity) || 10;
      combatants.push({
        id: normalizeId(enemy.id) || `enemy-${index + 1}`,
        name: String(enemy.name || `Inimigo ${index + 1}`).slice(0, 40),
        kind: 'enemy',
        dexterity: dex,
        initiativeRoll: roll(20),
        initiative: 0,
        hp: Math.max(0, Number(enemy.hp) || 1),
        active: true
      });
    });
    combatants.forEach(c => { c.initiative = c.initiativeRoll + Math.floor((c.dexterity - 10) / 2); });
    combatants.sort((a, b) =>
      b.initiative - a.initiative ||
      b.dexterity - a.dexterity ||
      a.id.localeCompare(b.id)
    );
    assert(combatants.length > 0, 'Não há combatentes ativos.');
    state.phase = PHASES.COMBAT;
    state.combatants = combatants;
    state.turnOrder = combatants.map(c => c.id);
    state.turnIndex = 0;
    state.currentTurnId = state.turnOrder[0];
    state.round = 1;
    state.combatLog.push({ type: 'combat-started', round: 1, order: clone(state.turnOrder) });
    state.revision += 1;
    return clone(state);
  }

  function completeCombatTurn(state, combatantId, outcome) {
    assert(state.phase === PHASES.COMBAT, 'Não há combate em andamento.');
    assert(state.currentTurnId === normalizeId(combatantId), 'Não é o turno deste combatente.');
    const current = state.combatants.find(c => c.id === state.currentTurnId);
    assert(current && current.active, 'Combatente não está ativo.');
    if (outcome && outcome.hpDelta && outcome.targetId) {
      const target = state.combatants.find(c => c.id === normalizeId(outcome.targetId));
      assert(target && target.active, 'Alvo inválido ou já derrotado.');
      target.hp = Math.max(0, target.hp - Math.max(0, Number(outcome.hpDelta) || 0));
      if (target.hp <= 0) target.active = false;
    }
    current.active = current.kind === 'enemy' ? current.active : current.active;
    state.combatLog.push({
      type: 'turn-completed',
      round: state.round,
      combatantId: current.id,
      outcome: outcome ? clone(outcome) : null
    });
    const active = state.combatants.filter(c => c.active);
    const livingPlayers = active.filter(c => c.kind === 'player');
    const livingEnemies = active.filter(c => c.kind === 'enemy');
    if (!livingPlayers.length || !livingEnemies.length) {
      state.status = 'combat-ended';
      state.currentTurnId = null;
    } else {
      const activeIds = active.map(c => c.id);
      const currentIndex = activeIds.indexOf(current.id);
      const nextIndex = currentIndex < 0 || currentIndex === activeIds.length - 1 ? 0 : currentIndex + 1;
      if (nextIndex === 0) state.round += 1;
      state.turnOrder = activeIds;
      state.turnIndex = nextIndex;
      state.currentTurnId = activeIds[nextIndex];
    }
    state.revision += 1;
    return clone(state);
  }

  function endCombat(state) {
    assert(state.phase === PHASES.COMBAT, 'Não há combate em andamento.');
    state.phase = PHASES.EXPLORATION;
    state.status = 'active';
    state.combatants = [];
    state.turnOrder = state.players.filter(p => p.connected).map(p => p.id);
    state.turnIndex = 0;
    state.currentTurnId = state.turnOrder[0] || null;
    state.round = Math.max(1, state.round);
    state.revision += 1;
    return clone(state);
  }

  root.CronicasGameEngine = Object.freeze({
    MAX_PLAYERS, PHASES, createGameState, addPlayer, startExploration,
    submitExplorationAction, completeExplorationAction, setPlayerConnection,
    startCombat, completeCombatTurn, endCombat
  });
})(typeof window !== 'undefined' ? window : globalThis);

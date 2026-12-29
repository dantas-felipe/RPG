/* Crônicas do Mestre — motor de turnos v2
 * Módulo puro e determinístico. A autoridade do estado deve ser o backend;
 * este módulo também pode ser usado no cliente apenas para apresentação.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.CronicasGameEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_PLAYERS = 5;
  const MODES = Object.freeze({ EXPLORATION: "exploration", COMBAT: "combat" });

  function assert(condition, message) {
    if (!condition) {
      const error = new Error(message);
      error.code = "GAME_RULE";
      throw error;
    }
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function createSession({ roomId, campaignId, createdAt = Date.now() } = {}) {
    return {
      version: 2,
      roomId: roomId || null,
      campaignId: campaignId || null,
      createdAt,
      mode: MODES.EXPLORATION,
      round: 1,
      status: "waiting",
      players: [],
      enemies: [],
      turnOrder: [],
      turnIndex: 0,
      currentActorId: null,
      actionLog: [],
      pendingAction: null,
      revision: 0
    };
  }

  function addPlayer(session, player) {
    const next = clone(session);
    assert(next.status === "waiting" || next.status === "active", "A campanha não aceita novos jogadores neste momento.");
    assert(next.players.length < MAX_PLAYERS, "A sala já atingiu o limite de 5 jogadores.");
    assert(player && player.id && player.name, "Jogador inválido.");
    assert(!next.players.some(p => p.id === player.id), "Este jogador já está na sala.");
    next.players.push({
      id: String(player.id),
      name: String(player.name).slice(0, 24),
      characterId: player.characterId || null,
      dexterity: Number.isFinite(player.dexterity) ? player.dexterity : 10,
      hp: Number.isFinite(player.hp) ? player.hp : 1,
      hpMax: Number.isFinite(player.hpMax) ? player.hpMax : 1,
      connected: player.connected !== false,
      joinedAt: Number.isFinite(player.joinedAt) ? player.joinedAt : Date.now()
    });
    next.revision++;
    return next;
  }

  function startExploration(session) {
    const next = clone(session);
    assert(next.players.length > 0, "É necessário ao menos um jogador.");
    next.status = "active";
    next.mode = MODES.EXPLORATION;
    next.turnOrder = next.players.slice().sort((a, b) => a.joinedAt - b.joinedAt).map(p => p.id);
    next.turnIndex = 0;
    next.currentActorId = next.turnOrder[0] || null;
    next.pendingAction = null;
    next.revision++;
    return next;
  }

  function getCurrentActor(session) {
    return session.turnOrder[session.turnIndex] || null;
  }

  function assertActorTurn(session, actorId) {
    assert(session.status === "active", "A partida não está ativa.");
    assert(!session.pendingAction, "A ação anterior ainda está sendo processada pelo Mestre.");
    assert(getCurrentActor(session) === actorId, "Ainda não é a vez deste jogador.");
  }

  function submitExplorationAction(session, actorId, text, actionId) {
    assert(session.mode === MODES.EXPLORATION, "A partida não está em modo de exploração.");
    assertActorTurn(session, actorId);
    const clean = String(text || "").trim().slice(0, 500);
    assert(clean.length > 0, "Descreva uma ação antes de enviar.");
    const next = clone(session);
    next.pendingAction = {
      id: actionId || `act-${Date.now()}-${actorId}`,
      actorId,
      text: clean,
      submittedAt: Date.now(),
      status: "processing"
    };
    next.revision++;
    return next;
  }

  // Só o backend, depois de confirmar que a IA respondeu e aplicou efeitos,
  // deve chamar esta função.
  function resolveExplorationAction(session, actionId, outcome = {}) {
    const next = clone(session);
    assert(next.pendingAction && next.pendingAction.id === actionId, "Ação pendente não encontrada.");
    next.actionLog.push({
      ...next.pendingAction,
      status: "resolved",
      resolvedAt: Date.now(),
      narrative: String(outcome.narrative || "").slice(0, 4000)
    });
    next.pendingAction = null;
    next.turnIndex = (next.turnIndex + 1) % next.turnOrder.length;
    if (next.turnIndex === 0) next.round++;
    next.currentActorId = getCurrentActor(next);
    next.revision++;
    return next;
  }

  function beginCombat(session, enemies, random = Math.random) {
    const next = clone(session);
    assert(next.status === "active", "A campanha precisa estar ativa para iniciar combate.");
    assert(Array.isArray(enemies) && enemies.length > 0, "Informe ao menos um inimigo.");
    const combatants = [
      ...next.players.filter(p => p.hp > 0).map(p => ({
        id: p.id, name: p.name, side: "player", dexterity: p.dexterity,
        initiativeRoll: 1 + Math.floor(random() * 20)
      })),
      ...enemies.map((e, index) => ({
        id: String(e.id || `enemy-${index + 1}`),
        name: String(e.name || `Inimigo ${index + 1}`),
        side: "enemy",
        dexterity: Number.isFinite(e.dexterity) ? e.dexterity : 10,
        hp: Number.isFinite(e.hp) ? e.hp : 1,
        hpMax: Number.isFinite(e.hpMax) ? e.hpMax : (Number.isFinite(e.hp) ? e.hp : 1),
        initiativeRoll: 1 + Math.floor(random() * 20)
      }))
    ];
    combatants.forEach(c => {
      c.initiativeModifier = Math.floor((c.dexterity - 10) / 2);
      c.initiative = c.initiativeRoll + c.initiativeModifier;
    });
    combatants.sort((a, b) =>
      b.initiative - a.initiative ||
      b.dexterity - a.dexterity ||
      a.id.localeCompare(b.id)
    );
    next.mode = MODES.COMBAT;
    next.round = 1;
    next.enemies = combatants.filter(c => c.side === "enemy");
    next.turnOrder = combatants.map(c => c.id);
    next.turnIndex = 0;
    next.currentActorId = getCurrentActor(next);
    next.pendingAction = null;
    next.initiative = combatants;
    next.revision++;
    return next;
  }

  function completeCombatTurn(session, actorId, result = {}) {
    assert(session.mode === MODES.COMBAT, "A partida não está em combate.");
    assertActorTurn(session, actorId);
    const next = clone(session);
    next.actionLog.push({
      actorId,
      text: String(result.text || "").slice(0, 500),
      narrative: String(result.narrative || "").slice(0, 4000),
      resolvedAt: Date.now(),
      round: next.round
    });
    const living = new Set([
      ...next.players.filter(p => p.hp > 0).map(p => p.id),
      ...next.enemies.filter(e => e.hp > 0).map(e => e.id)
    ]);
    const remaining = next.turnOrder.filter(id => living.has(id));
    if (!remaining.length) {
      next.status = "finished";
      next.currentActorId = null;
      next.turnOrder = [];
    } else {
      const oldIndex = remaining.indexOf(actorId);
      const wrapped = oldIndex === -1 || oldIndex >= remaining.length - 1;
      next.turnOrder = remaining;
      next.turnIndex = wrapped ? 0 : oldIndex + 1;
      if (wrapped) next.round++;
      next.currentActorId = getCurrentActor(next);
    }
    next.revision++;
    return next;
  }

  function leaveCombat(session) {
    const next = clone(session);
    assert(next.mode === MODES.COMBAT, "A partida não está em combate.");
    next.mode = MODES.EXPLORATION;
    next.enemies = [];
    next.initiative = [];
    next.turnOrder = next.players.slice().sort((a, b) => a.joinedAt - b.joinedAt).map(p => p.id);
    next.turnIndex = 0;
    next.currentActorId = getCurrentActor(next);
    next.pendingAction = null;
    next.revision++;
    return next;
  }

  function setPlayerConnection(session, playerId, connected) {
    const next = clone(session);
    const player = next.players.find(p => p.id === playerId);
    assert(player, "Jogador não encontrado.");
    player.connected = Boolean(connected);
    next.revision++;
    return next;
  }

  return Object.freeze({
    MAX_PLAYERS, MODES, createSession, addPlayer, startExploration,
    getCurrentActor, submitExplorationAction, resolveExplorationAction,
    beginCombat, completeCombatTurn, leaveCombat, setPlayerConnection
  });
});

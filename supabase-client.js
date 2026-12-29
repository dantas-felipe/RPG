/* Crônicas do Mestre v2 — cliente Supabase.
 * Apenas a chave publishable/anon pode ficar no navegador.
 * A autoridade do turno e chamadas privadas da IA permanecem no backend.
 */
(function () {
  'use strict';

  const SUPABASE_URL = 'https://racrcbszjypefpacvdhe.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_1h-lMvyVGwBvXn6J8SMdMw_9EUzcm3c';

  let client = null;
  let currentChannel = null;

  function getClient() {
    if (client) return client;
    if (!window.supabase || !window.supabase.createClient) {
      throw new Error('Biblioteca Supabase não carregou. Atualize a página e tente novamente.');
    }
    client = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return client;
  }

  async function ensureAnonymousSession() {
    const sb = getClient();
    const { data: sessionData, error: sessionError } = await sb.auth.getSession();
    if (sessionError) throw sessionError;
    if (sessionData.session) return sessionData.session;
    const { data, error } = await sb.auth.signInAnonymously();
    if (error) throw error;
    if (!data.session) throw new Error('O Supabase não criou uma sessão anônima.');
    return data.session;
  }

  async function createRoom(playerName, character) {
    const sb = getClient();
    await ensureAnonymousSession();
    const { data, error } = await sb.rpc('create_game_room', {
      p_player_name: String(playerName || '').trim(),
      p_character: character || {}
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.room_id || !row.room_code) throw new Error('Resposta inválida ao criar sala.');
    return row;
  }

  async function joinRoom(roomCode, playerName, character) {
    const sb = getClient();
    await ensureAnonymousSession();
    const { data, error } = await sb.rpc('join_game_room', {
      p_room_code: String(roomCode || '').trim().toUpperCase(),
      p_player_name: String(playerName || '').trim(),
      p_character: character || {}
    });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || !row.room_id || !row.member_id) throw new Error('Resposta inválida ao entrar na sala.');
    return row;
  }

  async function getRoom(roomId) {
    const sb = getClient();
    await ensureAnonymousSession();
    const { data, error } = await sb.from('game_rooms')
      .select('id,room_code,status,phase,round_number,current_turn_id,turn_order,pending_action,game_state,revision')
      .eq('id', roomId).single();
    if (error) throw error;
    return data;
  }

  async function getMembers(roomId) {
    const sb = getClient();
    await ensureAnonymousSession();
    const { data, error } = await sb.from('game_room_members')
      .select('id,player_name,character,seat,connected,joined_at')
      .eq('room_id', roomId).order('seat');
    if (error) throw error;
    return data || [];
  }

  async function getEvents(roomId) {
    const sb = getClient();
    await ensureAnonymousSession();
    const { data, error } = await sb.from('game_events')
      .select('revision,event_type,payload,actor_member_id,created_at')
      .eq('room_id', roomId).order('revision');
    if (error) throw error;
    return data || [];
  }

  async function startExploration(roomId) {
    const sb = getClient();
    await ensureAnonymousSession();
    const { data, error } = await sb.rpc('start_exploration', { p_room_id: roomId });
    if (error) throw error;
    return data;
  }

  async function submitExplorationAction(roomId, action, actionId) {
    const sb = getClient();
    await ensureAnonymousSession();
    const { data, error } = await sb.rpc('submit_exploration_action', {
      p_room_id: roomId,
      p_action: String(action || ''),
      p_action_id: actionId || (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()))
    });
    if (error) throw error;
    return data;
  }

  async function processTurn(roomId, action, actionId) {
    const sb = getClient();
    await ensureAnonymousSession();
    const id = actionId || (window.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
    const { data, error } = await sb.functions.invoke('process-turn', {
      body: { room_id: roomId, action: String(action || ''), action_id: id }
    });
    if (error) {
      const detail = data && data.error;
      throw new Error(detail || error.message || 'Falha ao processar o turno.');
    }
    if (!data || !data.success) throw new Error((data && data.error) || 'O Mestre não concluiu o turno.');
    return data;
  }

  async function subscribeRoom(roomId, onChange) {
    const sb = getClient();
    await ensureAnonymousSession();
    if (currentChannel) await sb.removeChannel(currentChannel);
    currentChannel = sb.channel('game-room-' + roomId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_room_members', filter: 'room_id=eq.' + roomId }, payload => onChange && onChange({ type: 'members', payload }))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_events', filter: 'room_id=eq.' + roomId }, payload => onChange && onChange({ type: 'event', payload }))
      .subscribe();
    return currentChannel;
  }

  async function leaveRealtime() {
    if (!client || !currentChannel) return;
    await client.removeChannel(currentChannel);
    currentChannel = null;
  }

  window.CronicasSupabase = Object.freeze({
    ensureAnonymousSession, createRoom, joinRoom, getRoom, getMembers, getEvents,
    startExploration, submitExplorationAction, processTurn, subscribeRoom, leaveRealtime
  });
})();

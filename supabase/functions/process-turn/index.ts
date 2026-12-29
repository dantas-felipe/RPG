// Crônicas do Mestre — valida e grava a resposta gerada pelo Puter.js no navegador do jogador da vez.
// A chave/conta do provedor de IA nunca é solicitada nem armazenada pelo Supabase.
// Deploy: supabase functions deploy process-turn
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const cleanText = (value: unknown, max = 500) => String(value ?? "").trim().slice(0, max);

function sanitizeResult(value: any) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Resposta do Mestre inválida.");
  const narrative = cleanText(value.narrativa, 3000);
  if (!narrative) throw new Error("O Mestre não retornou uma narrativa.");
  return {
    narrativa: narrative,
    opcoes_rapidas: Array.isArray(value.opcoes_rapidas) ? value.opcoes_rapidas.slice(0, 3).map((x: unknown) => cleanText(x, 100)).filter(Boolean) : [],
    // As alterações de ficha ficam registradas, mas não são aplicadas até a etapa de estado compartilhado.
    alteracoes: Array.isArray(value.alteracoes) ? value.alteracoes.slice(0, 10) : [],
    solicitar_rolagem: value.solicitar_rolagem && typeof value.solicitar_rolagem === "object" ? value.solicitar_rolagem : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);
  const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return json({ error: "Configuração interna do Supabase incompleta." }, 500);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "Sessão necessária." }, 401);
  let body: { room_id?: string; action_id?: string; master_result?: unknown };
  try { body = await req.json(); } catch { return json({ error: "Corpo da requisição inválido." }, 400); }
  const roomId = cleanText(body.room_id, 64), actionId = cleanText(body.action_id, 80);
  if (!roomId || !actionId) return json({ error: "Sala e identificador da ação são obrigatórios." }, 400);
  let result;
  try { result = sanitizeResult(body.master_result); } catch (e) { return json({ error: (e as Error).message }, 400); }

  const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false, autoRefreshToken: false } });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) return json({ error: "Sessão inválida ou expirada." }, 401);
  const { data: member, error: memberError } = await admin.from("game_room_members").select("id,player_name,connected").eq("room_id", roomId).eq("user_id", authData.user.id).maybeSingle();
  if (memberError) return json({ error: "Não foi possível validar o jogador." }, 500);
  if (!member || !member.connected) return json({ error: "Você não está conectado a esta sala." }, 403);
  const { data: room, error: roomError } = await admin.from("game_rooms").select("phase,current_turn_id,pending_action").eq("id", roomId).maybeSingle();
  if (roomError || !room) return json({ error: "Sala não encontrada." }, 404);
  if (room.phase !== "exploration" || room.current_turn_id !== member.id) return json({ error: "Este jogador não está mais com o turno ativo." }, 409);
  if (!room.pending_action || room.pending_action.id !== actionId || room.pending_action.member_id !== member.id) return json({ error: "A ação pendente não corresponde a este jogador." }, 409);

  const masterResult = { ...result, actor_member_id: member.id, actor_name: member.player_name, action: cleanText(room.pending_action.text, 500), action_id: actionId, created_at: new Date().toISOString() };
  const { data: completion, error: completionError } = await admin.rpc("complete_exploration_action", { p_room_id: roomId, p_action_id: actionId, p_master_result: masterResult });
  if (completionError) return json({ error: "Não foi possível concluir o turno. " + completionError.message }, 409);
  return json({ success: true, action_id: actionId, result, turn: completion });
});

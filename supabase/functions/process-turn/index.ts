// Crônicas do Mestre — processamento confiável de um turno de exploração.
// Deploy: supabase functions deploy process-turn
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

function cleanText(value: unknown, max = 500): string {
  return String(value ?? "").trim().slice(0, max);
}

function parseGeminiJson(text: string) {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("O Mestre retornou uma resposta inválida.");
  const parsed = JSON.parse(cleaned.slice(start, end + 1));
  return {
    narrativa: cleanText(parsed.narrativa, 3000) || "O silêncio pesa sobre o grupo.",
    opcoes_rapidas: Array.isArray(parsed.opcoes_rapidas)
      ? parsed.opcoes_rapidas.slice(0, 3).map((x: unknown) => cleanText(x, 100))
      : [],
    alteracoes: Array.isArray(parsed.alteracoes) ? parsed.alteracoes.slice(0, 10) : [],
    solicitar_rolagem: parsed.solicitar_rolagem && typeof parsed.solicitar_rolagem === "object"
      ? parsed.solicitar_rolagem
      : null,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  const model = Deno.env.get("GEMINI_MODEL") || "gemini-2.5-flash";

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: "Configuração interna do Supabase incompleta." }, 500);
  }
  if (!geminiKey) {
    return json({ error: "O Mestre IA ainda não foi configurado no servidor (GEMINI_API_KEY)." }, 503);
  }

  const authorization = req.headers.get("Authorization");
  if (!authorization) return json({ error: "Sessão necessária." }, 401);

  let body: { room_id?: string; action?: string; action_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Corpo da requisição inválido." }, 400);
  }

  const roomId = cleanText(body.room_id, 64);
  const action = cleanText(body.action, 500);
  const requestedActionId = cleanText(body.action_id, 80);
  if (!roomId || !action) return json({ error: "Informe a sala e a ação do personagem." }, 400);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "Sessão inválida ou expirada." }, 401);
  const userId = userData.user.id;

  const { data: member, error: memberError } = await admin
    .from("game_room_members")
    .select("id,player_name,character,connected,seat")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .maybeSingle();
  if (memberError) return json({ error: "Não foi possível validar o jogador." }, 500);
  if (!member || !member.connected) return json({ error: "Você não está conectado a esta sala." }, 403);

  const { data: room, error: roomError } = await admin
    .from("game_rooms")
    .select("id,phase,current_turn_id,pending_action,game_state,round_number")
    .eq("id", roomId)
    .maybeSingle();
  if (roomError || !room) return json({ error: "Sala não encontrada." }, 404);
  if (room.phase !== "exploration") return json({ error: "A sala não está em fase de exploração." }, 409);
  if (room.current_turn_id !== member.id) return json({ error: "Ainda não é a sua vez." }, 409);

  // Permite repetir a chamada se a conexão cair depois do envio, sem duplicar a ação.
  let actionId = requestedActionId;
  if (room.pending_action) {
    const pending = room.pending_action;
    if (pending.member_id !== member.id || pending.text !== action) {
      return json({ error: "Já existe outra ação aguardando o Mestre." }, 409);
    }
    actionId = cleanText(pending.id, 80);
  } else {
    if (!actionId) actionId = crypto.randomUUID();
    const { error: submitError } = await userClient.rpc("submit_exploration_action", {
      p_room_id: roomId,
      p_action: action,
      p_action_id: actionId,
    });
    if (submitError) return json({ error: submitError.message || "Não foi possível enviar a ação." }, 409);
  }

  const { data: members, error: rosterError } = await admin
    .from("game_room_members")
    .select("player_name,character,seat")
    .eq("room_id", roomId)
    .order("seat");
  if (rosterError) return json({ error: "Não foi possível carregar as fichas do grupo." }, 500);

  const party = (members || []).map((m) => {
    const c = (m.character && typeof m.character === "object") ? m.character : {};
    return {
      name: cleanText(c.name || m.player_name, 24),
      race: cleanText(c.race, 40),
      cls: cleanText(c.cls, 40),
      level: Number(c.level || 1),
      hp: Number(c.hp || 0),
      hpMax: Number(c.hpMax || 0),
      ac: Number(c.ac || 0),
      stats: c.stats || {},
      inventory: Array.isArray(c.inventory) ? c.inventory.slice(0, 30) : [],
    };
  });

  const history = await admin.from("game_events")
    .select("event_type,payload,created_at")
    .eq("room_id", roomId)
    .order("revision", { ascending: false })
    .limit(12);

  const systemPrompt = `Você é o Mestre de uma campanha de RPG de fantasia sombria chamada Crônicas do Mestre. Responda em português brasileiro.
Grupo atual (dados das fichas): ${JSON.stringify(party)}
Contexto recente de eventos: ${JSON.stringify((history.data || []).reverse())}
Regras:
- Narre de forma imersiva e concisa, em 2 a 4 frases.
- Respeite as ações e dê espaço a todos os personagens.
- Não invente alterações mecânicas sem justificativa.
- Responda exclusivamente com JSON válido neste formato:
{"narrativa":"texto","opcoes_rapidas":["opção 1","opção 2","opção 3"],"alteracoes":[],"solicitar_rolagem":null}
- Se houver risco real, solicite teste: {"jogador":"nome","dado":"d20","atributo":"DES","cd":12,"motivo":"descrição"}.
- Use apenas FOR, DES, CON, INT, SAB ou CAR como atributo.
- As alterações são apenas sugestões nesta etapa; não afirme que fichas foram atualizadas.`;

  const geminiResponse = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: `Jogador ${member.player_name} (turno ${room.round_number}) fez a seguinte ação: ${action}` }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.85 },
      }),
    },
  );

  if (!geminiResponse.ok) {
    const detail = await geminiResponse.text();
    console.error("Gemini API error", geminiResponse.status, detail.slice(0, 1000));
    return json({ error: "O Mestre IA não conseguiu responder. A ação ficou aguardando; tente novamente." }, 502);
  }

  let result;
  try {
    const payload = await geminiResponse.json();
    const raw = payload?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || "";
    result = parseGeminiJson(raw);
  } catch (error) {
    console.error("Invalid Gemini response", error);
    return json({ error: "O Mestre IA retornou uma resposta inválida. Tente novamente." }, 502);
  }

  const masterResult = {
    ...result,
    actor_member_id: member.id,
    actor_name: member.player_name,
    action,
    action_id: actionId,
    created_at: new Date().toISOString(),
  };

  const { data: completion, error: completionError } = await admin.rpc("complete_exploration_action", {
    p_room_id: roomId,
    p_action_id: actionId,
    p_master_result: masterResult,
  });
  if (completionError) {
    console.error("Could not complete turn", completionError);
    return json({ error: "A resposta foi gerada, mas não foi possível concluir o turno. Tente novamente." }, 500);
  }

  return json({ success: true, action_id: actionId, result, turn: completion });
});

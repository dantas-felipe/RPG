# Configurar o Supabase — Crônicas do Mestre v2

## 1. Aplicar o banco
1. Abra o painel do projeto Supabase.
2. Entre em **SQL Editor**.
3. Abra o arquivo `supabase/migrations/202612290001_initial_multiplayer.sql` desta branch no GitHub.
4. Copie o conteúdo completo, cole no SQL Editor e execute.
5. Confirme que as tabelas `game_rooms`, `game_room_members` e `game_events` foram criadas.

## 2. Obter configuração pública do frontend
No painel, entre em **Project Settings → API** (ou **Connect**, dependendo da versão):
- Project URL
- Publishable key (ou anon/public key legado)

Esses dois valores são destinados ao frontend. Não compartilhe nem publique a `service_role` key.

## 3. Autenticação
A primeira integração usa Supabase Auth. Ative **Authentication → Providers → Anonymous Sign-Ins** para permitir que jogadores entrem sem cadastro tradicional. Para produção, podemos adicionar conta por e-mail e recuperação de personagem.

## 4. Limites de segurança
- Nunca colocar `service_role` key no HTML, JavaScript público, GitHub Pages ou mensagem.
- As funções de criação/entrada/ação exigem sessão autenticada.
- A conclusão de turno é exclusiva do backend com service role; a chave não vai para o navegador.
- As Edge Functions e os segredos de IA serão configurados no painel Supabase, fora do repositório.

## 5. Publicar a conclusão segura do turno

O Mestre continua usando o **Puter.js**, como no jogo original. Não crie chave Gemini nem configure segredo de IA no Supabase. O navegador do jogador que está com a vez chama `puter.ai.chat`; o Supabase apenas valida a sessão, confirma a ação pendente e grava o resultado estruturado.

1. Instale o Supabase CLI e faça login: `supabase login`.
2. Na pasta do projeto, vincule o repositório ao projeto: `supabase link --project-ref racrcbszjypefpacvdhe`.
3. Publique a função: `supabase functions deploy process-turn`.

O Supabase fornece à Edge Function as variáveis internas `SUPABASE_URL`, `SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY`. A chave service role permanece somente no ambiente da função e nunca deve ser copiada para o frontend.

## 6. Situação da integração

- O lobby e as salas usam Supabase.
- O cliente registra a ação com `submitExplorationAction` e chama `completeTurn` após o retorno do Puter.js.
- A função valida o usuário, a sala, o turno e o identificador da ação pendente; depois conclui via RPC protegida.
- O chat da branch de testes já chama `process-turn` e reconstrói a narrativa a partir dos eventos compartilhados.
- As alterações mecânicas de ficha, rolagens compartilhadas e combate ainda não estão integrados.
- Para usar a função, publique-a conforme as instruções acima. Não é necessária `GEMINI_API_KEY`.

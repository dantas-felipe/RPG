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

## 5. Próxima integração
Depois de aplicar o SQL e fornecer Project URL + Publishable/anon key, integrar autenticação anônima, criar/entrar em salas e sincronizar lista de membros/eventos na interface atual.

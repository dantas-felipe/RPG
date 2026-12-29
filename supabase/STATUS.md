# Estado da integração Supabase — Crônicas do Mestre

## O que está conectado nesta etapa
- Cliente Supabase carregado pelo `index.html`.
- Login anônimo automático usando a opção Anonymous do Supabase Auth.
- Criação de sala por `create_game_room`.
- Entrada por código usando `join_game_room`.
- Validação de limite de cinco membros feita no banco.
- Consulta e atualização em tempo real da lista de participantes.
- Compartilhamento do convite com código da sala.

## Como testar o lobby
1. Publique/acesse a branch `v2-multiplayer-turnos` (não a `main`).
2. Abra o jogo em uma janela e clique em **Criar sala**.
3. Copie o convite ou o código de seis caracteres.
4. Abra o convite em outro navegador/dispositivo e clique em **Entrar**.
5. Confira se os dois personagens aparecem na lista de participantes.
6. Repita em até cinco sessões para validar o limite.

Use sessões/navegadores diferentes para que cada participante tenha sua própria identidade anônima. Se abrir duas abas na mesma sessão, elas podem compartilhar o mesmo usuário autenticado e o banco as reconhecerá como o mesmo membro.

## O que ainda NÃO está pronto
O lobby não significa que a partida cooperativa já esteja concluída. Ainda faltam:
- Tela de jogo compartilhada com estado de campanha persistido.
- Envio de ações somente pelo jogador da vez e avanço após a resposta do Mestre.
- Função server-side que chama a IA e conclui a ação com a RPC protegida.
- Combate compartilhado com iniciativa D20 + modificador de Destreza.
- Sincronização de mensagens, fichas, inventário, rolagens e reconexão.
- Testes reais com 2 a 5 jogadores.

Não iniciar a campanha multiplayer nem expor uma chave `service_role` no navegador. A chave Publishable usada em `supabase-client.js` é pública por projeto; segredos da IA e service role devem ficar apenas em Supabase Edge Function Secrets.

## Branch
Todo o trabalho está em `v2-multiplayer-turnos`. A branch principal `main` permanece sem alterações por esta integração.

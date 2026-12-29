# Estado da integração Supabase — Crônicas do Mestre

## O que está conectado nesta etapa
- Cliente Supabase carregado pelo `index.html`.
- Login anônimo automático usando a opção Anonymous do Supabase Auth.
- Criação de sala por `create_game_room` e entrada por código com `join_game_room`.
- Limite de cinco membros validado no banco.
- Lista de participantes e eventos sincronizados em tempo real.
- Botão para iniciar exploração em grupo.
- O jogador da vez registra a ação no Supabase; o banco valida a ordem de turnos.
- O navegador do jogador da vez chama o Mestre com `puter.ai.chat`, preservando o provedor e a autenticação temporária do jogo original.
- A Edge Function `process-turn` valida sessão, jogador, turno e ação pendente e grava a resposta do Puter pela RPC protegida. Nenhuma chave Gemini é necessária.
- Eventos de ação e narrativa são reconstruídos para todos os membros da sala.

## Como testar o lobby
1. Publique/acesse a branch `v2-multiplayer-turnos` (não a `main`).
2. Abra o jogo em uma janela e clique em **Criar sala**.
3. Copie o convite ou o código de seis caracteres.
4. Abra o convite em outro navegador/dispositivo e clique em **Entrar**.
5. Confira se os dois personagens aparecem na lista de participantes.
6. Repita em até cinco sessões para validar o limite.

Use sessões/navegadores diferentes para que cada participante tenha sua própria identidade anônima. Se abrir duas abas na mesma sessão, elas podem compartilhar o mesmo usuário autenticado e o banco as reconhecerá como o mesmo membro.

## O que ainda falta
- Publicar a Edge Function `process-turn` no projeto Supabase (não é necessário cadastrar chave Gemini).
- Testar com duas sessões independentes (dois navegadores/dispositivos).
- Aplicar e sincronizar alterações de HP, XP, ouro e inventário no banco; nesta etapa a IA recebe as fichas, mas suas sugestões de alterações não são aplicadas.
- Integrar testes de dados compartilhados e pedidos de rolagem.
- Implementar combate compartilhado com iniciativa D20 + modificador de Destreza.
- Implementar reconexão e tratamento de jogadores que desconectam durante uma partida.
- Rodar testes automatizados e validação real no navegador.

**Não considerar pronto para produção:** ainda não houve teste de ponta a ponta, auditoria de segurança nem publicação da função.

## Branch
Todo o trabalho está em `v2-multiplayer-turnos`. A branch principal `main` permanece sem alterações por esta integração.


## O que ainda falta
- Publicar a Edge Function `process-turn` no projeto Supabase (sem chave Gemini).
- Testar com duas sessões independentes (dois navegadores/dispositivos).
- Aplicar e sincronizar alterações de HP, XP, ouro e inventário no banco; nesta etapa a IA recebe as fichas, mas suas sugestões de alterações não são aplicadas.
- Integrar testes de dados compartilhados e pedidos de rolagem.
- Implementar combate compartilhado com iniciativa D20 + modificador de Destreza.
- Implementar reconexão e tratamento de jogadores que desconectam durante uma partida.
- Rodar testes automatizados e validação real no navegador.

**Não considerar pronto para produção:** ainda não houve teste de ponta a ponta, auditoria de segurança nem publicação da função. A branch principal `main` continua sem alterações.

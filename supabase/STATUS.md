# Estado da integração Supabase — Crônicas do Mestre

## O que está conectado nesta etapa
- Cliente Supabase carregado pelo `index.html`.
- Login anônimo automático para identificar cada participante.
- Criação de sala, entrada por código e limite de cinco jogadores.
- Lista de participantes e eventos sincronizados em tempo real.
- O banco valida a ordem de exploração e registra a ação pendente.
- O jogador da vez chama o Mestre por `puter.ai.chat`, preservando o provedor e o login temporário do jogo original.
- A Edge Function `process-turn` valida sessão, jogador, turno e ação pendente e grava a resposta do Puter pela RPC protegida.
- Não é necessária chave Gemini.

## Como testar o lobby
1. Publique/acesse a branch `v2-multiplayer-turnos` (não a `main`).
2. Abra o jogo em uma janela e clique em **Criar sala**.
3. Copie o convite ou o código de seis caracteres.
4. Abra o convite em outro navegador/dispositivo e clique em **Entrar**.
5. Confira se os dois personagens aparecem na lista.
6. Use até cinco sessões independentes para validar o limite.

Duas abas na mesma sessão podem compartilhar a mesma identidade anônima. Para testar jogadores diferentes, use navegadores ou dispositivos distintos.

## O que ainda falta
- Publicar a Edge Function `process-turn` no Supabase.
- Testar dois ou mais jogadores de ponta a ponta.
- Aplicar e sincronizar alterações de HP, XP, ouro e inventário.
- Integrar rolagens compartilhadas e pedidos de teste.
- Implementar combate compartilhado com iniciativa D20 + modificador de Destreza.
- Melhorar reconexão e recuperação de ação pendente após falha.
- Rodar testes automatizados e validação real no navegador.

**Não considerar pronto para produção:** ainda não houve teste de ponta a ponta nem auditoria de segurança. A branch `main` permanece sem alterações.

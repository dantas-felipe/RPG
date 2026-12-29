# Crônicas do Mestre — arquitetura v2

## Objetivo
Evoluir o jogo atual para partidas cooperativas de até cinco personagens, com exploração em ordem de entrada e combate por iniciativa D20. A versão publicada permanece na branch `main`; o desenvolvimento ocorre em `v2-multiplayer-turnos`.

## Módulos
- `game-engine.js`: máquina de estados determinística, sem UI, rede ou chamadas à IA.
- `index.html`: interface legada a preservar e integrar gradualmente.
- `tests/game-engine.test.cjs`: testes básicos do motor.

## Regras implementadas no primeiro incremento
- Máximo de cinco jogadores por sala.
- Exploração: ordem de entrada; somente o jogador atual pode enviar ação.
- A ação fica pendente enquanto o mestre processa; a vez só avança após conclusão.
- Combate: D20 + modificador de Destreza; inimigos entram na mesma fila.
- Empates: maior Destreza; persistindo, ordem estável pelo identificador.
- Desconexão durante exploração: jogador é removido da rotação quando não há ação pendente.

## Segurança e arquitetura final
O motor no navegador é apenas uma base compartilhada e não é uma fronteira de segurança. A versão multiplayer definitiva precisa executar as mesmas transições em um backend confiável, validar identidade/permissões, serializar comandos por sala e persistir cada revisão. A IA deve produzir uma proposta narrativa/resultado estruturado; o backend valida e aplica alterações mecânicas.

## Próximas etapas
1. Integrar o painel de turnos à interface e conectar ações ao motor.
2. Criar backend autoritativo e persistência de campanhas.
3. Preservar Puter.js como provedor de IA; o jogador ativo chama o Mestre no próprio navegador e o backend valida/grava a conclusão do turno.
4. Sincronizar eventos e reconexão via realtime.
5. Testar 2–5 clientes reais antes de publicar.

## Testes locais
Com Node.js instalado:
```bash
node --test tests/game-engine.test.cjs
```

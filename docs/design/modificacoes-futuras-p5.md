# P5 mobile — plano de possíveis modificações

Ramo: `feature/p5-mobile-ui` (P5.1 e P5.2, ecrãs com dados fictícios).
Estado: todos os ecrãs foram construídos. `typecheck`, `lint` (0 avisos), `build` e `test:pwa` passam. Os dados fictícios não entram no `dist`.

Este documento junta o que os agentes deixaram por fazer, o que propuseram fora das suas pastas e os riscos que ainda não foram revistos. Os testes manuais ficam com o Dinis: qualquer erro encontrado deve ser acrescentado na secção 6.

Prioridade: **A** antes de pedir revisão à equipa · **B** antes de ligar ao backend · **C** quando houver tempo.

---

## 1. Revisão que ainda não foi feita (fase 3 do plano)

A fase 3 (agentes de revisão) não foi lançada, porque os testes ficam com o Dinis. Falta verificar:

| Prio. | O quê | Onde |
|---|---|---|
| A | Acessibilidade: contraste, alvos ≥ 48 px, foco visível, zoom a 200 %, leitores de ecrã | Todos os ecrãs |
| A | Regras de negócio: BR-038 (só entregas *Delivered* contam), valores desconhecidos = `null` e nunca 0, o plano nunca conta como trabalho, uma decisão de presença por trabalhador e dia | `features/deliveries`, `features/work`, `features/planning` |
| A | Percorrer os ecrãs com os 5 utilizadores, com e sem rede (botão *Dev*) | Todos |
| B | Código repetido entre funcionalidades (etiquetas de áreas, datas de negócio, filtros por propriedade) | `features/*/lib` |
| B | O `ConfirmSheet` não respondia a cliques com o painel do browser escondido. Confirmar num browser normal | `components/ui/ConfirmSheet.tsx` |

## 2. Tipos de domínio (`frontend/src/mocks/types.ts`)

Precisam de decisão da equipa, porque mexem no contrato que o P2.3 (`@app/shared`) vai definir.

| Prio. | Proposta | Porquê |
|---|---|---|
| B | `WorkBreak.counted: boolean` | BR-020 exige um tratamento explícito. Hoje todas as pausas são descontadas. |
| B | `PlanAssignment.breakStart`, `breakEnd`, `breakCounted` | UC-08 A14. Hoje o plano só guarda `breakMinutes`. |
| B | `Worker.idDocumentDescription`, `Worker.notes` | Pedido pelo ecrã de trabalhadores. |
| B | `Delivery.declaredOrigin`, `Delivery.createdAt` e os restantes campos do talão de origem | Pedido pelo ecrã de entregas. |
| C | Permissão `weighing.correct` | Hoje quem regista talões também os corrige. |
| B | Estado "eliminação pendente" no repositório | Um registo apagado sem rede desaparece logo. Devia ficar visível até o servidor responder. |

## 3. Componentes partilhados

| Prio. | Proposta | Ficheiro |
|---|---|---|
| A | Ligar o rótulo à caixa com `aria-labelledby` explícito (a árvore de acessibilidade mostrou "on" em vez do texto) | `components/ui/Checkbox.tsx` |
| B | `ConfirmSheet` com espaço para conteúdo próprio (`children`): lista de períodos, avisos | `components/ui/ConfirmSheet.tsx` |
| C | `ListRow` com ação à direita (por exemplo, "Remove") | `components/ui/ListRow.tsx` |
| C | `Stat` com unidade separada do número | `components/ui/Stat.tsx` |
| B | Mostrar os toasts acima da `ActionDock`, para não a tapar | `components/ui/Toast.tsx` |
| B | `CampaignSwitcher` mostra só as campanhas das propriedades do utilizador | `components/shell/CampaignSwitcher.tsx` |
| C | A 180 px de largura, o nome da campanha parte-se letra a letra. Confirmar se o `flex-wrap` já resolve | `components/shell/AppBar.tsx` |

## 4. Datas, horas e fuso horário

| Prio. | Proposta |
|---|---|
| Feito | As horas passam a ser mostradas e introduzidas no fuso do `workspace.timezone` (funções em `lib/format.ts`), também nas entregas, trabalhadores e planeamento. Chegadas e partidas são comparadas como instantes, não como texto. |
| B | Os seletores nativos de data e hora seguem o idioma do telemóvel e podem mostrar 12 h. Decidir se se aceita isso ou se se usa um campo próprio de 24 h. |

## 5. Funcionalidades que ficaram de fora

| Prio. | Ecrã | O que falta | Motivo |
|---|---|---|---|
| C | Planeamento (UC-09) | Vista por trabalhador e filtros por trabalhador, parcela e tarefa | Mantido simples. Só há Dia/Semana e filtro por propriedade. |
| C | Planeamento | Apagar um plano inteiro | Não estava no pedido. Hoje faz-se por *Edit*. |
| C | Planeamento (A8) | "Not available on this phone while offline" e preparar datas extra | Os dados fictícios têm sempre tudo. Só faz sentido com cache real (P4.2). |
| C | Planeamento | Reativar um trabalhador a partir do plano | O formulário encaminha para *Workers*. |
| B | Trabalho (UC-11 A3) | Passar um período para outro trabalhador ou outra data | Precisa de verificar presenças de vários trabalhadores. |
| B | Trabalho (UC-11 A6/A7) | Conflito com o servidor: comparar lado a lado e "manter valores do servidor" | Os dados fictícios não têm valores do servidor. Hoje só há texto de ajuda. |
| C | Trabalho | Estado de sincronização da presença no resumo diário | Só aparece na lista de presenças. |
| C | Dados fictícios | Gestor com `campaigns.manage` e âmbito limitado, campanha arquivada, propriedade sem parcelas | Para testar mais casos. |

## 6. Erros encontrados nos testes manuais

> Acrescentar aqui o que aparecer nos testes, com o ecrã, o utilizador, os passos e o que se esperava.

| # | Ecrã | Utilizador | Passos | Esperado | Obtido | Prio. |
|---|---|---|---|---|---|---|
| 1 | Entregas, chegada | — | Confirmar a chegada no mesmo minuto de uma partida guardada com segundos | Aceite | Recusada. Visto no código, não reproduzido | C |
| 2 | Entregas, editar viagem ou talão | — | Guardar sem mudar as horas | Instante original mantido | Perdem-se os segundos da viagem; na hora repetida da mudança para o inverno o desvio pode mudar. Visto no código | C |
| 3 | Talão de pesagem | — | Processamento que atravessa a meia-noite | Aceite | "end must be after start", porque início e fim usam a mesma data. Visto no código | B |

## 7. Como testar

```bash
VITE_DEV_SESSION=authenticated npm run dev -w frontend
```

Abrir `http://localhost:5173/app` com a vista de telemóvel (F12, depois Ctrl+Shift+M, 360 px).

- O botão *Dev* troca de utilizador, simula a falta de rede e envia os registos pendentes. Recarregar a página repõe os dados.
- Utilizadores:
  - Carmen: dona, pode tudo.
  - Javier: só consulta.
  - Lucía: campo, planeia, regista e corrige trabalho.
  - Andrés: entregas e talões; regista trabalho mas não o corrige.
  - Marta: valores financeiros.
- A campanha aberta por defeito é *Loma y Almendros*, onde estão o plano e o trabalho de hoje.

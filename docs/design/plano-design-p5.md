# OliveTrack — Plano de design e implementação de P5.1 e P5.2

Responsável: Dinis. Versão 2 de 07/12/2026: design aprovado; plano de trabalho com agentes à espera de aprovação.
Mockups: [`mockups-p5.html`](mockups-p5.html) (abrir no browser).

---

## 1. O que existe hoje no repositório

| Branch | Estado | Relevância para P5 |
|---|---|---|
| `main` (remota) | P2.1 e P2.2 concluídas: 11 módulos NestJS vazios (`property`, `campaign`, `worker`, `planning`, `attendance`, `delivery`…), shell da PWA com rota protegida `/app`, CI com 5 verificações. | **Base de trabalho.** A `main` local estava 18 commits atrás. |
| `project-skeleton` | Esqueleto antigo (demo de tarefas). Já integrado na `main` e depois limpo. | Nenhuma; não usar. |
| `docs/implementation-plan` | Plano de 18 issues (PT/EN) e relatório. Sem PR. | Fonte das tarefas de P5.1 e P5.2. |
| `docs/requirements-and-use-cases` | Relatório antigo e um **protótipo interativo** (`demo/index.html`) com ~40 ecrãs. | Inventário de ecrãs já mostrado; serviu de referência para a lista de páginas abaixo. |

Pontos que afetam diretamente o meu trabalho:

- `backend/prisma/schema.prisma` está **vazio** (P3.1, Mateo, previsto até 11/12) e `shared/src/index.ts` também
  (P2.3, Pepe, até 18/12). Até lá, os ecrãs trabalham com dados fictícios locais.
- A sessão é sempre `signed-out` até P4.1 (André). Para ver os ecrãs em desenvolvimento acrescentei
  `VITE_DEV_SESSION=authenticated`, que só tem efeito no servidor de desenvolvimento.
- O relatório exige interface em **inglês**, datas DD/MM/AAAA, 24 h e vírgula decimal (USA-06), alvos ≥ 44 px
  e contraste ≥ 4,5:1 (USA-07), uso a 360 px sem scroll horizontal (USA-08).

## 2. Esqueleto criado (sem design aplicado)

Branch local `feature/p5-ui-design-skeleton`, criada a partir de `origin/main`. Nada foi commitado.

```text
frontend/src/
├── components/PagePlaceholder.tsx     # corpo temporário de cada página
├── layouts/WorkspaceLayout.tsx        # conteúdo + navegação inferior (sem estilo final)
└── features/
    ├── properties/  routes.tsx + pages/ PropertiesList, PropertyForm, PropertyDetail, ParcelForm
    ├── campaigns/   routes.tsx + pages/ CampaignsList, CampaignForm, CampaignDetail, CampaignStart, CampaignClose
    ├── workers/     routes.tsx + pages/ WorkersList, WorkerForm, WorkerDetail
    ├── planning/    routes.tsx + pages/ Schedule, PlanForm
    ├── work/        routes.tsx + pages/ Today, Attendance, ActualWork, DailySummary, WorkCorrection
    ├── deliveries/  routes.tsx + pages/ DeliveriesList, DeliveryForm, DeliveryDetail, DeliveryArrival,
    │                                     TicketForm, AnalysisForm, CooperativeValueForm
    └── more/        pages/ More
```

### Mapa de rotas

| Rota | Página | Issue | Caso de uso |
|---|---|---|---|
| `/app` | Today | P5.2 | UC-10 |
| `/app/properties`, `/new`, `/:propertyId`, `/:propertyId/edit` | Properties | P5.1 | UC-05 |
| `/app/properties/:propertyId/parcels/new`, `/:parcelId/edit` | Parcel form | P5.1 | UC-05 |
| `/app/campaigns`, `/new`, `/:campaignId`, `/:campaignId/edit` | Campaigns | P5.1 | UC-06 |
| `/app/campaigns/:campaignId/start` | Start campaign | P5.2 | UC-06 A1–A3 |
| `/app/campaigns/:campaignId/close` | Close / reopen | P5.1 | UC-06 A6, A10 |
| `/app/workers`, `/new`, `/:workerId`, `/:workerId/edit` | Workers | P5.1 | UC-07 |
| `/app/plans`, `/new`, `/:planId/edit` | Schedule, Plan work | P5.1 | UC-08, UC-09 |
| `/app/work/attendance`, `/actual`, `/summary` | Attendance, Actual work, Summary | P5.2 | UC-10 |
| `/app/work/corrections/:recordId` | Correct work record | P5.2 | UC-11 |
| `/app/deliveries`, `/new`, `/:deliveryId`, `/:deliveryId/edit` | Deliveries | P5.2 | UC-15 |
| `/app/deliveries/:deliveryId/arrival` | Confirm arrival | P5.2 | UC-15 |
| `/app/deliveries/:deliveryId/ticket` | Weighing ticket | P5.2 | UC-16 |
| `/app/deliveries/:deliveryId/analysis` | Analysis | P5.2 | UC-17 |
| `/app/deliveries/:deliveryId/value` | Cooperative value | P5.2 | UC-18 |
| `/app/more` | More | — | USA-01 |

Navegação inferior: **Today · Plan · Deliveries · Workers · More**. Propriedades, campanhas e (mais tarde)
documentos e indicadores de P5.3 ficam em *More*. Destinos sem permissão não aparecem (USA-01).

## 3. Proposta de design (ver mockups)

| Elemento | Proposta |
|---|---|
| Cor primária | **Olival** `#3B5323` — ações principais, navegação ativa |
| Cor secundária | **Azeite** `#E2B33C` — destaque (campanha em curso, separador ativo, anel de foco); nunca texto |
| Cor terciária | **Azeitona** `#5A2F55` — dados de colheita (kg, entregas em transporte) |
| Neutros | Tinta `#22301C`, texto secundário `#5B6655`, linhas `#D3D8CC`, fundo Pedra `#F3F4EF`, superfície branca |
| Tipografia | Barlow Semi Condensed (títulos, números tabulares) + Atkinson Hyperlegible Next (texto, 17 px) |
| Botões | Primário (preenchido), secundário (tonal com contorno), terciário (texto sublinhado), destrutivo; 48 px, 56 px na ação fixa |
| Elemento distintivo | Carimbos de sincronização: **tracejado** = só no telemóvel, **contínuo** = aceite; sempre com ícone e texto |
| Estrutura de ecrã | Barra superior com seletor de campanha e estado de sincronização → conteúdo numa coluna → ação principal fixa na zona do polegar → barra de navegação |
| Formulários | Ecrã inteiro, etiquetas sempre visíveis, teclado numérico para kg, `type="time"` para horas, erro junto ao campo sem apagar o resto |

Todos os pares de cor usados para texto foram medidos: o mínimo é 5,4:1 (texto secundário sobre Pedra).

## 4. Branches e regras do trabalho

- **Branch de integração:** `feature/p5-mobile-ui`, criada a partir de `origin/main`. Recebe o esqueleto e os
  documentos de design já feitos e, depois, o trabalho de cada agente.
- **Branches dos agentes:** cada agente trabalha numa *worktree* isolada, numa branch
  `feature/p5-mobile-ui-<área>` (por exemplo `feature/p5-mobile-ui-deliveries`). Quando o agente termina, eu reviso
  o resultado e faço o merge local para `feature/p5-mobile-ui`.
- Cada agente só mexe na sua pasta (`features/<área>/` ou `components/ui/` ou `mocks/`). Dois agentes nunca
  editam o mesmo ficheiro; ficheiros comuns (`AppRoutes.tsx`, `index.css`, `package.json`) ficam comigo.
- **Nada vai para o GitHub sem o teu ok:** sem push, sem PR e sem issues até aprovares.
- Cada merge só entra se `npm run build`, `npm run typecheck -w frontend` e `npm run lint -w frontend` passarem.

## 5. Dados fictícios

Todos os dados são sintéticos (Q-NFR-03): nomes, NIF/documentos e matrículas inventados, sem pessoas reais.
Ficam em `frontend/src/mocks/` e só são carregados com `VITE_DEV_SESSION=authenticated` no servidor de desenvolvimento; não entram
no build de produção.

| Entidade | Quantidade | Variedade obrigatória |
|---|---|---|
| Contas (utilizadores) | 5 | 1 owner + 4 managers com permissões diferentes (só consulta, trabalho, entregas, financeiro) |
| Workspaces | 2 | O segundo só serve para provar que a cache não mistura workspaces (critério de P5.1) |
| Propriedades | 5 | Com e sem parcelas; uma arquivada; área declarada desconhecida numa |
| Parcelas | 10 | Distribuídas por 4 propriedades |
| Campanhas | 5 | 2 Planned, 2 In progress, 1 Closed; cobertura por propriedade inteira e por parcelas |
| Trabalhadores | 25 | Número do teste USA-02; 2 inativos, 2 condutores, 1 criado offline ainda local |
| Planos de trabalho | 5 dias | Plano mínimo, plano multi-área, horas em falta, período a atravessar a meia-noite |
| Presenças e trabalho real | 5 dias | Presentes, ausentes, pausas individuais, trabalhador em duas áreas, tarefa em falta |
| Entregas (viagens) | 8 | In transport, Delivered, Cancelled; origem mista; peso desconhecido |
| Tickets de pesagem | 5 | Pesos KILOS ASIGNADOS/TOTALES, penalização incluída e não incluída |
| Análises | 5 | Rendimento conhecido, desconhecido e sem peso aceite |
| Valores da cooperativa | 5 | Provisório, final e sem valor reportado |
| PDFs de evidência | 5 | Tickets e análises sintéticos, gerados por script, para testar a visualização |
| Imagens de evidência | 5 | JPG/PNG de talões sintéticos |
| Estados de sincronização | todos | Cada lista tem pelo menos um registo local, a enviar, aceite e a rever |

Uma barra de desenvolvimento (só em dev) permite trocar de utilizador entre os 5, simular offline e repor os dados.

## 6. Plano de trabalho com agentes

O objetivo é paralelizar o máximo possível sem que os agentes colidam. O trabalho está em três vagas: cada vaga
só começa quando a anterior estiver integrada e verificada.

### Vaga 0 — Preparação (eu, sequencial, ~1 h)

1. Criar `feature/p5-mobile-ui` com o esqueleto e os documentos de design; primeiro commit local.
2. Instalar `lucide-react@1.88.0`, `@fontsource/atkinson-hyperlegible-next@5.3.1` e
   `@fontsource/barlow-semi-condensed@5.3.1` (versões fixas, licenças ISC e OFL).
3. Tokens do design em `index.css` (`@theme` do Tailwind 4).
4. Contratos internos que os agentes partilham: tipos de domínio em `frontend/src/mocks/types.ts`, interface do
   repositório de dados em `frontend/src/data/` e fábrica de chaves de query por workspace. Com isto fixo, os agentes
   das vagas seguintes podem trabalhar em paralelo sem se bloquearem.

### Vaga 1 — Fundação (4 agentes em paralelo)

| Agente | Área (pasta) | Entrega |
|---|---|---|
| A1 · Controlos | `components/ui/` (botões, campos) | `Button`, `IconButton`, `Field`, `TextInput`, `NumberInput` (vírgula decimal, unidade), `TimeInput`, `Select`, `Segmented`, `Checkbox` |
| A2 · Feedback | `components/ui/` (estado) | `SyncStamp`, `StatusTag`, `Record`, `Card`, `BottomSheet`, `ConfirmSheet`, `Toast`, `EmptyState`, `OfflineBar` |
| A3 · Estrutura | `layouts/`, `components/shell/` | `AppBar` com `CampaignSwitcher`, `BottomNav` filtrada por permissão, `ActionDock`, `WorkspaceLayout` final |
| A4 · Dados | `mocks/`, `data/` | Todos os dados da secção 5, API fictícia com latência, gerador dos 5 PDFs, barra de desenvolvimento |

A1 e A2 têm ficheiros diferentes dentro de `components/ui/`. No fim da vaga: página interna `/app/dev/ui` com todos
os componentes, para comparar com os mockups.

### Vaga 2 — Ecrãs (6 agentes em paralelo)

| Agente | Issue | Pasta | Ecrãs |
|---|---|---|---|
| B1 · Propriedades | P5.1 | `features/properties/` | Lista, detalhe, formulário de propriedade e de parcela, arquivo |
| B2 · Campanhas | P5.1 | `features/campaigns/` | Lista, detalhe, formulário, cobertura, iniciar, fechar e reabrir |
| B3 · Trabalhadores | P5.1 | `features/workers/` | Lista com pesquisa, perfil, criação (incluindo offline), edição, atividade |
| B4 · Planeamento | P5.1 | `features/planning/` | Semana, plano diário, plano multi-dia, copiar dia, informação em falta |
| B5 · Trabalho | P5.2 | `features/work/` | Today, presenças em grupo, trabalho real com pausas, resumo do dia, correções |
| B6 · Entregas | P5.2 | `features/deliveries/` | Lista, registar viagem, chegada, ticket, análise, valor, visualização dos PDFs |

Cada agente recebe: o caso de uso do relatório, os mockups, a biblioteca de componentes e os dados fictícios.
Critério de saída de cada agente: ecrãs a 360 px sem scroll horizontal, todos os estados (vazio, a carregar, erro,
offline, local/aceite) visíveis com os dados fictícios, e build/lint/typecheck verdes.

### Vaga 3 — Verificação (3 agentes em paralelo, só leitura)

| Agente | Verifica |
|---|---|
| C1 · Acessibilidade | Contraste, alvos ≥ 44 px, foco, etiquetas, zoom a 200 % (USA-07, USA-08) |
| C2 · Revisão de código | Erros, duplicação entre features, regras de negócio dos casos de uso (ex.: só Delivered conta, BR-038) |
| C3 · Percurso no browser | Fluxo completo de campo num viewport de telemóvel com os 5 utilizadores, com capturas de ecrã |

Os problemas encontrados voltam para o agente da área respetiva ou corrijo eu. No fim, mostro-te o resultado
antes de qualquer push.

### Fora desta ronda

- **Endpoints NestJS de P5.1/P5.2:** dependem do schema de P3.1, que ainda está vazio na `main`. Entram numa
  ronda seguinte com um agente por módulo (`property`, `campaign`, `worker`, `planning`, `attendance`, `delivery`).
- **Ligação à outbox e à sincronização real:** depende de P3.3 e P4.2.
- **Teste em modo avião num telemóvel real:** tem de ser feito por ti.

## 7. Riscos

| Risco | Efeito | Resposta |
|---|---|---|
| Schema (P3.1) e contratos (P2.3) atrasam | Sem API real | Ecrãs sobre a interface de dados da vaga 0, trocada depois pela API real |
| Tipos locais divergem dos contratos de P2.3 | Retrabalho | Tipos isolados em `mocks/types.ts` para substituir de uma vez |
| Agentes produzem estilos diferentes | Interface inconsistente | Só componentes da vaga 1; nada de cores soltas fora dos tokens; revisão C2 |
| Conflitos de merge | Atraso | Pastas exclusivas por agente; ficheiros comuns só comigo |
| Sessão (P4.1) só a 23/12 | `/app` fechado | `VITE_DEV_SESSION` só em desenvolvimento |
| Pepe (P5.3) precisa dos mesmos componentes | Duplicação | Partilhar `components/ui` com ele depois da vaga 1 |

## 8. O que falta aprovar

1. Nome da branch de integração `feature/p5-mobile-ui` e das branches dos agentes `feature/p5-mobile-ui-<área>`.
2. As três dependências novas (secção 6, vaga 0). O P2.1 pede revisão de dependências; convém avisar o Hugo.
3. A tabela de dados fictícios (secção 5), incluindo a exceção de 2 workspaces e 25 trabalhadores.
4. As três vagas com 13 agentes no total (4 + 6 + 3), cada um na sua worktree, com merge local feito por mim.
5. Commits locais nas branches, sem push nem PR até nova aprovação.
6. Os endpoints do backend ficarem para uma ronda seguinte, depois do P3.1.

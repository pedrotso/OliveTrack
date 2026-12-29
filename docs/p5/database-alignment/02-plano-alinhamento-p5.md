# Plano de alinhamento do P5 com a base de dados

## Objetivo

Alterar os modelos, o frontend P5, os contratos/API e o fluxo offline para que os dados usados pela aplicação correspondam às entidades, relações, validações e estados suportados pelo schema Prisma/PostgreSQL. Os mocks continuam úteis para desenvolvimento, mas passam a implementar os mesmos contratos de domínio e não um modelo paralelo.

O plano não inclui ainda o SQL de dados de demonstração. Esse ficheiro é uma etapa posterior, depois de estabilizar o contrato e as decisões de schema indicadas abaixo. O plano específico dos endpoints, autenticação/autorização e sincronização está em `03-plano-api-p5-1.md`.

## Estado geral em 2026-12-29

- [x] Markdown 1 revisto; decisões de alinhamento incorporadas neste plano.
- [x] Fundação inicial das Fases 0–1 implementada e enviada no commit `d4e5566` (`feat(shared): add validated P5 domain contracts`).
- [ ] Fase 1 completa: contratos de escrita/leitura dos restantes domínios, validação dos fixtures e migração dos consumidores ainda faltam; DTOs de trabalhadores e propriedades/parcelas já foram ligados aos contratos partilhados.
- [x] Fatias verticais online de trabalhadores, propriedades/parcelas e campanhas/coberturas implementadas; [ ] completar Fase 2 nos restantes domínios e iniciar Fases 3–5.
- [ ] Confirmar se `origin/main` avançou antes de começar a próxima implementação.

## Princípios de implementação

1. Definir primeiro os contratos de domínio e DTOs a partir do schema e das regras de negócio; não fazer conversão improvisada de objetos do mock no componente.
2. Manter a experiência de ecrã quando possível, mas tornar explícito o estado incompleto/local e validar antes de enviar operações que exigem campos completos.
3. Representar relações de forma normalizada no API/client (por exemplo, campanhas e coberturas; planos, atribuições e períodos; entregas e lotes/origens).
4. Usar o backend como autoridade para autorização, regras, revisões e aceitação. A UI não deve simular `accepted` como se fosse confirmação do servidor.
5. Separar dados persistidos no servidor, drafts locais, estado da outbox e estado de upload de ficheiros.
6. Adicionar migração apenas para conceitos de negócio que se decidam manter e que não possam ser derivados nem representados com os campos atuais.

## Fase 0 — confirmar a base de trabalho e inventariar a API

- Baseline documental: `origin/main` em `f3b3d04` (inclui o PR #40); a branch atual contém o alinhamento e a implementação inicial no commit `d4e5566`. Antes de novas alterações de código, confirmar se `origin/main` avançou e preservar as alterações locais.
- Confirmar os contratos atuais em `shared/`, controllers/services Nest e schema da branch escolhida. O baseline verificado tem os módulos P5 registados, mas sem handlers HTTP de domínio, e o módulo sync sem push/pull funcional.
- Aplicar as decisões de `01-diferencas-mocks-schema.md`: retirar `Property.notes`, `WorkPlan.notes`, `Campaign.plannedEnd`, `Delivery.tripNumber` e `WorkPeriod.correctedBy/correctionReason` do contrato de produção; mapear `municipality` para `textualLocation`, estados de arquivo para `archivedAt`, e `awaiting` para ausência de decisão de presença.
- Preparar migrações forward para os dados exigidos pelos casos de uso mas ausentes no schema: `Worker.notes`; variedade reportada e método de colheita em `OliveBatch`; e data de reporte, referência e observações em `TicketValuation`. A coluna `reportedDate` fica nullable para registos históricos sem data de origem segura, mas novos comandos têm de a exigir.
- Mapear identificações `DNI`/`NIE` diretamente e `NIF`/passaporte para `Other` com descrição, mantendo país e número como texto. A criação do trabalhador exige os campos obrigatórios mesmo offline; um trabalhador criado localmente pode ter estado pendente, mas não dados de identidade incompletos.
- Manter períodos incompletos, sem decisão de presença, valores ainda desconhecidos e ficheiros por carregar como drafts/estado local; só submeter entidades centrais quando cumprirem os campos e relações obrigatórios.
- Substituir pausas expressas apenas por minutos por intervalos com início, fim e tratamento contado/não contado, conforme UC-08 A14 e BR-020.
- Validar os campos de origem de tickets/análises através de schemas tipados para `sourceMetadata`; não usar JSON livre para ocultar campos de negócio sem requisito.

### Estado

- [x] Baseline P5, diferenças mock/schema e decisões de campos sem equivalente documentados.
- [x] Extensões Prisma aprovadas implementadas por migration forward.
- [ ] Reconfirmar o estado de `origin/main` no início da próxima sessão de implementação.

## Fase 1 — contratos canónicos e validação

### Ficheiros/áreas

- `shared/src/**` e `shared/package.json`: criar/ajustar tipos, enums, schemas de validação e operações de domínio partilhados, se este for o pacote canónico no repositório.
- `frontend/src/mocks/types.ts`: deixar de ser a origem dos tipos de produção. Migrar os consumidores para contratos partilhados; reduzir este ficheiro a fixtures/adaptadores temporários e removê-lo quando não tiver consumidores.
- `backend/src/modules/**`: DTOs/schemas de entrada e saída coerentes com os contratos e com as constraints Prisma.
- `backend/prisma/schema.prisma` e `backend/prisma/migrations/`: alterar apenas após decisões da Fase 0. Gerar migração forward e rever SQL; nunca editar a migração aplicada.

### Resultado esperado

- Tipos de leitura e comandos de escrita separados quando diferem (por exemplo, entidade normalizada vs formulário agregador).
- Enums alinhados, em particular attendance, IDs oficiais, campanha, entrega e valuation.
- Tipos de rascunho distinguíveis de entidades persistidas completas.
- Datas/hora com `businessTimezone`/`captureTimezone` explícitos.
- Dados de origem tipados para ticket/análise; `sourceMetadata` não substitui campos estruturados pedidos pelo relatório.
- O contrato de pausa usa intervalos e `countsAsWork`; `breakMinutes` não é persistido como substituto.

### Implementação inicial

- [x] `shared/src/p5.ts` fornece schemas Zod e tipos iniciais para os registos P5, enumerações, pausas/períodos, identidade do trabalhador e criação de valuation.
- [x] `frontend/src/mocks/types.ts` reutiliza primitivas e enumerações partilhadas, mantendo view models/drafts separados.
- [x] A migration forward `20261229010000_p5_domain_contracts` acrescenta notas do trabalhador, variedade/método do lote e metadados de valuation. `reportedDate` admite `NULL` em leituras históricas; `p5TicketValuationCreateSchema` exige a data em novas escritas.
- [x] Teste focado cobre identidade `other`, data da valuation e ordem temporal da pausa.
- [ ] Completar contratos de escrita/leitura e drafts para todos os agregados, validar `sourceMetadata` no formato efetivamente persistido e confirmar os schemas contra cada modelo Prisma.
- [ ] Criar DTOs Nest e testes por endpoint/serviço; esta fundação ainda não é consumida por controllers nem liga as screens à API.

### Estado

**Parcialmente concluída.** A fundação partilhada, a migration e os DTOs/handlers de trabalhadores estão implementados; contratos dos outros domínios e os seus boundaries backend continuam pendentes.

## Fase 2 — camada de dados e API

**Estado: parcial.** As fatias de trabalhadores, propriedades/parcelas e campanhas/coberturas estão implementadas; os outros domínios e integração frontend continuam pendentes.

Começar por uma fatia vertical de trabalhadores: consultas/criação/edição autenticadas, validação pelo contrato partilhado, autorização de workspace/grants, transação Prisma quando necessária e testes de controller/service. Proteger explicitamente leitura/edição de `Worker.notes`; depois repetir o padrão nos outros domínios.

### Frontend

- `frontend/src/data/repository.ts`: substituir CRUD genérico por operações que expressem agregados/ações reais (ler propriedades e parcelas; guardar campanha com cobertura; guardar plano/atribuições; registar attendance e períodos; registar entrega/lotes/transporte; anexar evidência).
- `frontend/src/data/hooks.ts` e `frontend/src/data/queryKeys.ts`: tipar hooks com contratos canónicos, invalidar também queries dependentes e manter isolamento por workspace.
- `frontend/src/data/SessionProvider.tsx`, `frontend/src/data/session.ts`, `frontend/src/routing/RequireSession.tsx`: trocar sessão mock por resposta de autenticação real e contexto da membership/grants; eliminar depender do utilizador fixo selecionado.
- `frontend/src/App.tsx`: selecionar implementação real de API em runtime autenticado e mocks apenas em desenvolvimento; remover a sessão autenticada de variável de ambiente quando a auth real estiver ligada.

### Backend

- `backend/src/modules/worker/`: implementados consulta, criação, edição com revisão e arquivo, usando contratos partilhados e autorização de workspace/grants/disponibilidade.
- `backend/src/modules/property/`: implementados consulta/criação/edição/arquivo de propriedades e consulta/criação/edição/arquivo de parcelas, com grants por propriedade e revisão. Criação de propriedade é owner-only por não existir `propertyId` para um grant scoped; testes unitários e de integração PostgreSQL cobrem os caminhos autorizados e recusados.
- `backend/src/modules/campaign/`: implementadas listagem/detalhe, criação/edição com cobertura normalizada e ações start/close, com grants por propriedade, revisão otimista e testes unitários/PostgreSQL.
- `backend/src/modules/planning/`, `attendance/`, `delivery/`, `document/`, `indicator/` e `sync/`: implementar endpoints e serviços de leitura/escrita, validação, transações e autorização. Os controllers desses domínios continuam sem handlers de domínio.
- `backend/src/modules/workspace/`: fornecer workspace ativo, membership e grants eficazes sem expor listas mock de permissões.
- `backend/src/modules/auth/`: usar a sessão real do utilizador e ligar a identidade aos comandos protegidos.
- `backend/src/prisma/`: centralizar acesso/transações Prisma e mapear constraints/erros para respostas de domínio estáveis.

## Fase 3 — migração das screens P5 por domínio

**Estado: por iniciar.**

### Propriedades e parcelas

- Rever `features/properties/pages/{PropertiesListPage,PropertyDetailPage,PropertyFormPage,ParcelFormPage}.tsx`, `components/PropertyBits.tsx` e `lib/propertyData.ts`.
- Substituir `municipality`, boolean `archived` e `variety` por contrato alinhado: `textualLocation`, `archivedAt`/estado derivado e variedades no formato definido. Retirar `Property.notes`; não persistir notas de acesso/códigos de portão como metadados.
- Garantir operações atómicas para propriedades, parcelas e arquivamento; tratar conflitos de revisão.

### Campanhas e coberturas

- Rever `features/campaigns/pages/{CampaignsListPage,CampaignDetailPage,CampaignFormPage,CampaignStartPage,CampaignClosePage}.tsx`, `components/{CampaignNotice,CoverageList,CoveragePicker}.tsx` e `lib/{campaignRules,coverageSelection,notice,useCampaignData}.ts`.
- Modelar cobertura a partir de linhas propriedade/parcela; tratar propriedade inteira com parcela nula; buscar detalhes necessários de forma consistente.
- Usar a data planeada de início definida no UC-06. Retirar `plannedEnd` do contrato e dos formulários, pois o requisito não define uma data de fim planeada.
- Fazer start/close via operações de domínio e deixar backend validar transição/estado.

### Trabalhadores

- Rever `features/workers/pages/{WorkersListPage,WorkerDetailPage,WorkerFormPage}.tsx`, `components/{DuplicatesSheet,WorkerActivity}.tsx` e `lib/{activity,duplicates,workerText}.ts`.
- Adaptar ID oficial, país, telefone e competências aos campos reais; mapear `NIF`/passaporte para `Other` com descrição; retirar `isDriver` do perfil. Preservar `Worker.notes` opcional, exigido pelo UC-07, na migração e no contrato.
- Trocar `active` por estado calculado a partir do arquivo; permitir edição incompleta no formulário, mas criar a proposta local só quando os campos obrigatórios estiverem preenchidos.
- Ligar duplicados à resposta/validação real do servidor; não inventar estado `review` persistido no worker.

### Planeamento, presença e trabalho

- Rever `features/planning/{components,pages,lib,routes}.tsx/ts`: `DayPlan`, `PartEditor`, `PlanForm`, `SourceSheets`, `WeekStrip`, `dates`, `draft`, `planning`, `sources`, `useReferenceData`, `PlanFormPage`, `SchedulePage`.
- Rever `features/work/{components,pages,lib,routes}.tsx/ts`: `AddWorkerSheet`, `AdjustSheet`, `AttendanceRow`, `CampaignNotice`, `WorkDateField`, `ActualWorkPage`, `AttendancePage`, `DailySummaryPage`, `TodayPage`, `WorkCorrectionPage`, e todos os helpers `campaignState`, `describe`, `proposal`, `time`, `useAttendanceDecisions`, `useWorkDate`, `useWorkDay`, `workModel`.
- Desnormalizar dados recebidos para os componentes de UI, mas escrever as relações normalizadas por comandos de plano/assignment/period/break.
- Trocar `awaiting` por ausência de linha de presença e mostrar a confirmação pendente apenas na UI. Uma atribuição pode existir sem horas, mas um período real só é persistido depois de completo; manter propostas incompletas no estado local.
- Substituir `breakMinutes` por períodos de pausa planeados/reais com início, fim e `countsAsWork`. Não converter duração numa hora de início inventada.
- Definir comandos de correção autorizados e com controlo de revisão; obter o ator da sessão, sem guardar `correctedBy`/`correctionReason` como campos do período.

### Entregas e evidências

- Rever `features/deliveries/{components,pages,lib,routes}.tsx/ts`: `DeliveryGate`, `DetailSection`, `EvidenceField`, `EvidenceList`, `EvidenceViewer`, `FormStates`, `SourceSheet`, `UploadStateLabel`, todas as páginas de delivery/ticket/analysis/value, `deliveryData`, `useDeliveryData`, `useSaveEvidence`.
- Separar entidade entrega, transporte e lotes de origem no contrato API; retirar `tripNumber`, sem equivalente no UC-15, e guardar variedade/método de colheita reportados em cada lote, sem os inferir da parcela.
- Preservar referência, cooperativa, dados da fonte, MEDIANERIA e informação de penalização em schemas tipados de origem/ajuste; não recalcular nem aplicar novamente valores reportados.
- Acrescentar ao valor atual a data de reporte obrigatória em novas escritas e referência/observações opcionais. Manter `reportedDate` nullable apenas para leituras históricas sem origem verificável; manter um valor sem montante como “sem valor reportado”/draft, não como `ticket_valuation`.
- Tratar registo de chegada/cancelamento como ações de domínio; obter status do backend.
- Trocar `EvidenceFile.url` por metadados de ficheiro e URL assinada/rota fornecida pelo backend. Implementar upload, disponibilidade e anexação (`source_attachment`) separados do SQL de negócio.
- Não submeter analysis/valuation incompletas como entidades persistidas se os campos obrigatórios faltarem.

## Fase 4 — offline e sincronização

**Estado: por iniciar.** A implementação local do P3.3 já existe; esta fase refere-se à adaptação necessária aos contratos/API finais e à sincronização servidor-cliente.

### Ficheiros a rever

- `frontend/src/offline/{db,files,index,localRepository,meta,operations,outbox,prepared,proposals,references,seed,types}.ts`.
- `frontend/src/offline/test/{factories,files.test,localRepository.test,networkMode.test,prepared.test,seed.test}.ts`.
- `frontend/src/mocks/{store,control,DevToolbar,index}.ts[x]` e `frontend/src/mocks/fixtures/*.ts`.

### Alterações

- Atualizar stores/índices IndexedDB e factories com os contratos finais e agregados normalizados.
- Distinguir entidade local, operação pendente, resposta aceite, conflito e revisão; não transportar o enum mock `SyncState` como campo de domínio.
- Ajustar preparação, dependências e replay da outbox aos comandos API reais, incluindo IDs client-generated e idempotência.
- Manter fixtures de cenário para UI, mas fazê-las passar pelos mesmos schemas/validators e usar uma implementação mock da nova interface de operações.
- Separar estado do binário/upload do registo `stored_file` e do vínculo `source_attachment`.

## Fase 5 — UI transversal e remoção de acoplamentos

**Estado: por iniciar.**

- `frontend/src/components/ui/{RecordCard,StatusTag,SyncStamp,syncStyles,statusLabels}.tsx/ts`: consumir estados canónicos de domínio e estado de sincronização apenas onde aplicável.
- `frontend/src/components/shell/{SyncSummary,OfflineBar,CampaignSwitcher,CurrentCampaign,shellContext,currentCampaignContext}.tsx/ts`: dados reais da sessão/workspace/campanha e status de sync provenientes do serviço; não depender dos fixtures.
- `frontend/src/components/shell/*`, `frontend/src/layouts/*`, `frontend/src/AppRoutes.tsx`, `frontend/src/routing/*`: verificar que navegação e acesso continuam coerentes com estados reais e permissions.
- `frontend/src/mocks/DevToolbar.tsx`: manter exclusivamente dev; identificar utilizador por fixtures só no modo mock.
- `frontend/src/mocks/README.md`: atualizar após mudança do contrato e documentar limites dos fixtures.

## Sequência recomendada

1. [x] Resolver as decisões de campos sem equivalente no Markdown 1.
2. [x] Implementar a fundação inicial de contratos partilhados e a migration aprovada; [ ] terminar contratos de todos os domínios e DTOs.
3. [x] Confirmar a branch contra a `main` atual e implementar/testar operações e autorização para trabalhadores, propriedades/parcelas e campanhas/coberturas; [ ] continuar a fatia online nos restantes domínios.
4. [ ] Substituir os tipos mock na camada de dados e ligar leituras/escritas das screens por domínio.
5. [ ] Adaptar IndexedDB, outbox e upload; manter o mock repository como fixture válida do mesmo contrato.
6. [ ] Atualizar componentes dependentes de status/sync e retirar o caminho de auth de demonstração do fluxo autenticado real.
7. [ ] Só depois de o contrato final estar estável, criar a especificação do seed e SQL idempotente para demonstração.

## Critérios de conclusão

- As screens P5 autenticadas leem e escrevem pela API, sem depender de `frontend/src/mocks/types.ts` como contrato de produção.
- Cada operação persiste relações correspondentes às tabelas do schema e respeita workspace, membership, grants e constraints.
- Não são enviados valores fora de enum nem entidades incompletas como registos aceites.
- Dados offline/drafts e estados de upload têm representação separada da entidade central persistida.
- Fixtures de desenvolvimento validam contra os contratos finais e continuam a suportar os cenários UI intencionais.
- Os campos do P5 sem equivalente no schema têm decisão documentada e implementada: remover os não exigidos, derivar os estados correspondentes e adicionar migrações apenas para dados pedidos pelos casos de uso.
- Os documentos de alinhamento são atualizados se o schema/contrato mudar durante a implementação.

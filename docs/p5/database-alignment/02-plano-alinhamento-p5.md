# Plano de alinhamento do P5 com a base de dados

## Objetivo

Alterar os modelos, o frontend P5, os contratos/API e o fluxo offline para que os dados usados pela aplicação correspondam às entidades, relações, validações e estados suportados pelo schema Prisma/PostgreSQL. Os mocks continuam úteis para desenvolvimento, mas passam a implementar os mesmos contratos de domínio e não um modelo paralelo.

O plano não inclui ainda o SQL de dados de demonstração. Esse ficheiro é uma etapa posterior, depois de estabilizar o contrato e as decisões de schema indicadas abaixo. O plano específico dos endpoints, autenticação/autorização e sincronização está em `03-plano-api-p5-1.md`.

## Princípios de implementação

1. Definir primeiro os contratos de domínio e DTOs a partir do schema e das regras de negócio; não fazer conversão improvisada de objetos do mock no componente.
2. Manter a experiência de ecrã quando possível, mas tornar explícito o estado incompleto/local e validar antes de enviar operações que exigem campos completos.
3. Representar relações de forma normalizada no API/client (por exemplo, campanhas e coberturas; planos, atribuições e períodos; entregas e lotes/origens).
4. Usar o backend como autoridade para autorização, regras, revisões e aceitação. A UI não deve simular `accepted` como se fosse confirmação do servidor.
5. Separar dados persistidos no servidor, drafts locais, estado da outbox e estado de upload de ficheiros.
6. Adicionar migração apenas para conceitos de negócio que se decidam manter e que não possam ser derivados nem representados com os campos atuais.

## Fase 0 — confirmar a base de trabalho e inventariar a API

- Trabalhar sobre a `main` atualizada ou criar branch de integração a partir dela, preservando as alterações/documentos locais.
- Confirmar os contratos atuais em `shared/`, controllers/services Nest e schema da branch escolhida. O levantamento atual mostra controllers P5 sem handlers HTTP CRUD; confirmar o estado depois da sincronização antes de implementar.
- Definir se notas de propriedade/plano, `plannedEnd`, `tripNumber`, dados de cooperativa/participação e correções de trabalho são campos persistidos. Para cada um, decidir: remover da UI, derivar, guardar em metadados existentes ou adicionar ao schema com migração.
- Definir mapeamento de identificações (`NIF`, `DNI`, `NIE`, passaporte/outros) para `OfficialIdType` mais país/número e validação. Definir se telefone/documento passam a obrigatórios no formulário ou se o schema deve aceitar rascunhos.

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

## Fase 2 — camada de dados e API

### Frontend

- `frontend/src/data/repository.ts`: substituir CRUD genérico por operações que expressem agregados/ações reais (ler propriedades e parcelas; guardar campanha com cobertura; guardar plano/atribuições; registar attendance e períodos; registar entrega/lotes/transporte; anexar evidência).
- `frontend/src/data/hooks.ts` e `frontend/src/data/queryKeys.ts`: tipar hooks com contratos canónicos, invalidar também queries dependentes e manter isolamento por workspace.
- `frontend/src/data/SessionProvider.tsx`, `frontend/src/data/session.ts`, `frontend/src/routing/RequireSession.tsx`: trocar sessão mock por resposta de autenticação real e contexto da membership/grants; eliminar depender do utilizador fixo selecionado.
- `frontend/src/App.tsx`: selecionar implementação real de API em runtime autenticado e mocks apenas em desenvolvimento; remover a sessão autenticada de variável de ambiente quando a auth real estiver ligada.

### Backend

- `backend/src/modules/property/`, `campaign/`, `worker/`, `planning/`, `attendance/`, `delivery/`, `document/`, `indicator/` e `sync/`: implementar endpoints e serviços de leitura/escrita, validação, transações e autorização. Os controllers atuais inspecionados só injetam o service, sem rotas CRUD declaradas.
- `backend/src/modules/workspace/`: fornecer workspace ativo, membership e grants eficazes sem expor listas mock de permissões.
- `backend/src/modules/auth/`: usar a sessão real do utilizador e ligar a identidade aos comandos protegidos.
- `backend/src/prisma/`: centralizar acesso/transações Prisma e mapear constraints/erros para respostas de domínio estáveis.

## Fase 3 — migração das screens P5 por domínio

### Propriedades e parcelas

- Rever `features/properties/pages/{PropertiesListPage,PropertyDetailPage,PropertyFormPage,ParcelFormPage}.tsx`, `components/PropertyBits.tsx` e `lib/propertyData.ts`.
- Substituir `municipality`, `notes`, boolean `archived` e `variety` por contrato alinhado: textual location, archivedAt/estado derivado e variedades no formato definido. Se notas continuarem necessárias, implementar decisão de schema/API primeiro.
- Garantir operações atómicas para propriedades, parcelas e arquivamento; tratar conflitos de revisão.

### Campanhas e coberturas

- Rever `features/campaigns/pages/{CampaignsListPage,CampaignDetailPage,CampaignFormPage,CampaignStartPage,CampaignClosePage}.tsx`, `components/{CampaignNotice,CoverageList,CoveragePicker}.tsx` e `lib/{campaignRules,coverageSelection,notice,useCampaignData}.ts`.
- Modelar cobertura a partir de linhas propriedade/parcela; tratar propriedade inteira com parcela nula; buscar detalhes necessários de forma consistente.
- Alinhar datas: não apresentar `plannedEnd` persistente até existir no contrato/schema ou ser substituído por conceito acordado.
- Fazer start/close via operações de domínio e deixar backend validar transição/estado.

### Trabalhadores

- Rever `features/workers/pages/{WorkersListPage,WorkerDetailPage,WorkerFormPage}.tsx`, `components/{DuplicatesSheet,WorkerActivity}.tsx` e `lib/{activity,duplicates,workerText}.ts`.
- Adaptar ID oficial, país, telefone e competências aos campos reais; retirar `isDriver` do perfil ou tratá-lo apenas como propriedade derivada de contexto de transporte, conforme decisão de domínio.
- Trocar `active` por estado calculado a partir do arquivo; manter casos incompletos como draft até passarem validação.
- Ligar duplicados à resposta/validação real do servidor; não inventar estado `review` persistido no worker.

### Planeamento, presença e trabalho

- Rever `features/planning/{components,pages,lib,routes}.tsx/ts`: `DayPlan`, `PartEditor`, `PlanForm`, `SourceSheets`, `WeekStrip`, `dates`, `draft`, `planning`, `sources`, `useReferenceData`, `PlanFormPage`, `SchedulePage`.
- Rever `features/work/{components,pages,lib,routes}.tsx/ts`: `AddWorkerSheet`, `AdjustSheet`, `AttendanceRow`, `CampaignNotice`, `WorkDateField`, `ActualWorkPage`, `AttendancePage`, `DailySummaryPage`, `TodayPage`, `WorkCorrectionPage`, e todos os helpers `campaignState`, `describe`, `proposal`, `time`, `useAttendanceDecisions`, `useWorkDate`, `useWorkDay`, `workModel`.
- Desnormalizar dados recebidos para os componentes de UI, mas escrever as relações normalizadas por comandos de plano/assignment/period/break.
- Trocar `awaiting` por ausência de decisão/estado de draft. Separar período aberto de período submetível; exigir hora final, tarefa e timezone conforme contrato.
- Definir fluxo de correção para substituir `correctedBy`/`correctionReason` improvisados por comando auditável aceito pelo backend.

### Entregas e evidências

- Rever `features/deliveries/{components,pages,lib,routes}.tsx/ts`: `DeliveryGate`, `DetailSection`, `EvidenceField`, `EvidenceList`, `EvidenceViewer`, `FormStates`, `SourceSheet`, `UploadStateLabel`, todas as páginas de delivery/ticket/analysis/value, `deliveryData`, `useDeliveryData`, `useSaveEvidence`.
- Separar entidade entrega, transporte e lotes de origem no contrato API; definir o destino de `tripNumber`, `variety`, cooperativa, percentagem e notas sem equivalentes diretos.
- Tratar registo de chegada/cancelamento como ações de domínio; obter status do backend.
- Trocar `EvidenceFile.url` por metadados de ficheiro e URL assinada/rota fornecida pelo backend. Implementar upload, disponibilidade e anexação (`source_attachment`) separados do SQL de negócio.
- Não submeter analysis/valuation incompletas como entidades persistidas se os campos obrigatórios faltarem.

## Fase 4 — offline e sincronização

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

- `frontend/src/components/ui/{RecordCard,StatusTag,SyncStamp,syncStyles,statusLabels}.tsx/ts`: consumir estados canónicos de domínio e estado de sincronização apenas onde aplicável.
- `frontend/src/components/shell/{SyncSummary,OfflineBar,CampaignSwitcher,CurrentCampaign,shellContext,currentCampaignContext}.tsx/ts`: dados reais da sessão/workspace/campanha e status de sync provenientes do serviço; não depender dos fixtures.
- `frontend/src/components/shell/*`, `frontend/src/layouts/*`, `frontend/src/AppRoutes.tsx`, `frontend/src/routing/*`: verificar que navegação e acesso continuam coerentes com estados reais e permissions.
- `frontend/src/mocks/DevToolbar.tsx`: manter exclusivamente dev; identificar utilizador por fixtures só no modo mock.
- `frontend/src/mocks/README.md`: atualizar após mudança do contrato e documentar limites dos fixtures.

## Sequência recomendada

1. Resolver decisões de campos sem equivalente e sincronizar a branch de trabalho com a `main` de referência.
2. Definir contratos compartilhados e enumerações, incluindo distinção entidade/draft/comando.
3. Implementar DTOs, operações e autorização no backend; adicionar migrações somente para decisões aprovadas.
4. Substituir os tipos mock na camada de dados e ligar leituras/escritas das screens por domínio.
5. Adaptar IndexedDB, outbox e upload; manter o mock repository como fixture válida do mesmo contrato.
6. Atualizar os componentes visuais dependentes de status/sync e retirar caminho de auth de demonstração do fluxo autenticado real.
7. Só depois de o contrato final estar estável, criar o documento de especificação do seed e o SQL idempotente para dados de demonstração.

## Critérios de conclusão

- As screens P5 autenticadas leem e escrevem pela API, sem depender de `frontend/src/mocks/types.ts` como contrato de produção.
- Cada operação persiste relações correspondentes às tabelas do schema e respeita workspace, membership, grants e constraints.
- Não são enviados valores fora de enum nem entidades incompletas como registos aceites.
- Dados offline/drafts e estados de upload têm representação separada da entidade central persistida.
- Fixtures de desenvolvimento validam contra os contratos finais e continuam a suportar os cenários UI intencionais.
- Os campos do P5 sem equivalente no schema têm decisão documentada e implementada (removidos/derivados ou adicionados com migração).
- Os documentos de alinhamento são atualizados se o schema/contrato mudar durante a implementação.

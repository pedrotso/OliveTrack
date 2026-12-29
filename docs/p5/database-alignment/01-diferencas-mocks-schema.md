# P5: diferenças entre os mocks e o schema da base de dados

## Objetivo e âmbito

Este documento compara o contrato de dados usado pelas screens P5 com o schema PostgreSQL/Prisma existente. O objetivo é orientar a alteração do P5 para que a interface e os seus modelos usem os conceitos e as regras da base de dados, em vez de criar um SQL que apenas copie os mocks para tabelas com significado diferente.

## Estado em 2026-12-29

- [x] Comparação entre os modelos mock P5 e o schema Prisma de referência concluída; decisões de alinhamento registadas abaixo.
- [x] Implementada a extensão inicial do schema para `Worker.notes`, variedade/método de colheita em `OliveBatch` e dados de reporte em `TicketValuation`.
- [x] Contratos Zod partilhados iniciais adicionados em `shared/src/p5.ts`; modelos de ecrã/drafts continuam separados em `frontend/src/mocks/types.ts`.
- [ ] Completar DTOs de entrada/saída no backend, operações API, autorização e migração dos consumidores frontend conforme os documentos 02 e 03.
- [ ] Rever se o baseline `origin/main` avançou antes de começar a próxima fatia de implementação.

### Referências analisadas

- Mocks e tipos P5: `frontend/src/mocks/types.ts` e `frontend/src/mocks/fixtures/`.
- Acesso aos dados no frontend: `frontend/src/data/` e `frontend/src/offline/`.
- Schema de referência: `backend/prisma/schema.prisma` em `origin/main` (`f3b3d04`, após o PR #40). A extensão P5 está na migration forward desta branch.
- Módulos da API: `backend/src/modules/`.

A comparação inicial foi feita na branch `fix/p5-database-api-plan`, no commit `d4e5566`, baseada no baseline `origin/main` (`f3b3d04`). O baseline inclui a UI P5 integrada no PR #37, autenticação/autorização do PR #38 e armazenamento offline do PR #39, com a correção da outbox do PR #40. O commit `d4e5566` adicionou contratos partilhados e a migration inicial de alinhamento; `b88d1bf` implementou a API de trabalhadores. A API de propriedades/parcelas foi implementada na fatia atual; campanhas e restantes domínios continuam sem handlers CRUD e o módulo de sync não fornece push/pull. Adaptar o frontend ao schema exige contratos e operações API: o schema, por si só, não disponibiliza dados às screens.

## Diferenças gerais

1. **Os tipos do P5 são modelos de ecrã, não modelos Prisma.** `EntityMap` representa coleções convenientes para a UI. O schema relacional separa agregados em tabelas relacionadas.
2. **O P5 usa `sync` como estado de cada registo.** Valores `local`, `sending`, `accepted` e `review` não são colunas gerais das tabelas de domínio. O backend tem revisão, timestamps e tabelas de operações/feed para sincronização, com um ciclo de vida diferente.
3. **A UI grava objetos completos através de `save` e `remove`.** `DataRepository` oferece CRUD genérico, enquanto a API/schema modelam operações de negócio e relações específicas. A interface de persistência não pode ser ligada diretamente a Prisma sem contratos de domínio.
4. **Há valores mock que não são válidos no schema.** Exemplos: `attendance.status = awaiting`, `WorkPeriod.task = null` ou `end = null`, e análise sem rendimento. Devem tornar-se estados/drafts explícitos no frontend ou ser persistidos apenas quando os dados obrigatórios estão completos.
5. **Os fixtures testam isolamento e estados de sincronização.** Dados como segundo workspace, elementos locais e elementos em revisão servem a UI. Não significam que exista o mesmo estado persistido no servidor.

## Comparação por entidade

### Workspace e utilizador

| Mock P5 | Schema | Diferença e consequência |
|---|---|---|
| `Workspace { id, name, timezone }` | `workspace { id, name, businessTimezone, status, timestamps, revision }` | `timezone` corresponde a `businessTimezone`. O frontend precisa tratar o estado e consumir o workspace real da sessão/API. |
| `User { id, workspaceId, name, email, role, permissions, propertyScope }` | `app_user` + `workspace_membership` + `access_grant` | A base separa conta, membership no workspace e grants por operação/propriedade. `role`, lista `permissions` e `propertyScope` não são colunas de `app_user`. A UI deve receber memberships/grants do backend e derivar as permissões efetivas a partir deles. |
| Roles `owner`/`manager` e permissões P5 em strings | `WorkspaceRole` e `AccessGrant.operationCode` + `propertyId` | O owner/manager existe na membership; cada autorização com âmbito de propriedade requer grant. As strings P5 têm de ser alinhadas com o catálogo de operações do backend, sem guardar a lista mock como se fosse uma coluna. |
| Todos os utilizadores mock têm uma sessão selecionável | `UserCredential`, `AuthSession`, desafios e ativação | Um registo `app_user` não equivale a uma conta autenticável. O seletor de utilizador da DevToolbar é apenas simulação. Credenciais e sessões pertencem ao fluxo de autenticação. |

### Propriedades, parcelas e campanhas

| Mock P5 | Schema | Diferença e consequência |
|---|---|---|
| `Property`: `name`, `municipality`, `declaredAreaHa`, `archived`, `notes` | `property`: `name`, `textualLocation`, `declaredAreaHa`, `oliveVarieties`, `archivedAt`, `createdByUserId`, timestamps, `revision` | Mapear `municipality` para `textualLocation`; derivar `archived` de `archivedAt`. `notes` não é requisito do UC-05 e sai do contrato de produção. |
| `Parcel`: `propertyId`, `name`, `declaredAreaHa`, `variety`, `archived` | `parcel`: `workspaceId`, `propertyId`, `name`, `declaredAreaHa`, `oliveVarieties` JSON, `archivedAt`, timestamps e revisão | A variedade passa a `oliveVarieties`; arquivo é timestamp. Relações usam `workspaceId` e constraints compostas para impedir cruzar workspaces/propriedades. |
| `Campaign`: `plannedStart`, `plannedEnd`, `actualStart`, `actualEnd`, `status`, `coverage[]`, `archived` | `harvest_campaign` + `campaign_coverage` | `plannedStart` corresponde a `plannedStartDate`; `actualStart`/`actualEnd` e status têm correspondência. O UC-06 não define fim planeado: retirar `plannedEnd`. Cobertura é normalizada em uma linha por propriedade/parcela; `parcelId = null` representa propriedade inteira. Arquivo é `archivedAt`. |
| `CampaignCoverage { propertyId, parcelIds: ID[] | null }` | `campaign_coverage { campaignId, propertyId, parcelId? }` | Uma cobertura de todas as parcelas vira uma linha com `parcelId` nulo. Uma cobertura parcial vira várias linhas, uma por parcela. O array não pode ser gravado como uma coluna. |
| `CampaignStatus`: `planned`, `in_progress`, `closed` | enum Prisma `CampaignStatus` | Valores alinhados. A UI ainda deve usar as datas/estado retornados pela API e respeitar regras de transição do backend, em vez de editar qualquer campo livremente. |

### Trabalhadores, planeamento, presenças e trabalho

| Mock P5 | Schema | Diferença e consequência |
|---|---|---|
| `Worker`: `fullName`, `phone?`, `idNumber?`, `idDocumentType?`, `country?`, `isDriver`, `canOperateMachinery`, `active` | `worker`: `fullName`, `telephone`, `officialIdType`, `officialIdCountry`, `officialIdNumber`, `officialIdDescription?`, `fiscalId?`, `capabilityDescription?`, `canOperateMachinery`, `archivedAt` | O UC-07 exige telefone e identificação também na criação offline. O enum aceita `dni`, `nie`, `other`; mapear `NIF`/passaporte para `other` com descrição, mantendo país/número como texto. `isDriver` sai do perfil e pertence ao transporte; `active` deriva de `archivedAt`. |
| `WorkPlan { campaignId, date, assignments[], notes? }` | `work_plan` + `planned_assignment` + `planned_work_period` + `planned_break` | Plano é por campanha/data. Cada trabalhador/área é uma atribuição; períodos planeados e pausas são tabelas próprias. O UC-08 não define `notes`, pelo que sai do contrato. `task` e horas pertencem aos períodos, não à atribuição em bloco. |
| `PlanAssignment { workerId, area, task?, start?, end?, breakMinutes? }` | `planned_assignment` + filhos `planned_work_period` e `planned_break` | `area` divide-se em `propertyId` e `parcelId?`; período tem timestamps completos e `captureTimezone`; pausa guarda início/fim e `countsAsWork`. Substituir a duração isolada por entrada do intervalo, conforme UC-08 A14/BR-020. |
| `AttendanceStatus = awaiting | present | absent` | enum `AttendanceStatus = present | absent` em `daily_attendance` | `awaiting` significa que ainda não existe linha de decisão para uma pessoa esperada/selecionada; só `present` e `absent` são persistidos. |
| `Attendance { workerId, date, status }` | `daily_attendance { workerId, workDate, attendanceStatus }` | Há correspondência direta para `present`/`absent`, com unicidade trabalhador/data/workspace. |
| `WorkPeriod { campaignId, workerId, date, area, task?, start, end?, breaks[], correctedBy?, correctionReason? }` | `actual_work_assignment` + `work_period` + `work_break` | A base liga o trabalho à attendance e assignment; período exige `actualStart`, `actualEnd`, `captureTimezone` e `taskCode`. Pausas são linhas separadas. `task` nula/período aberto ficam como proposta local, não `work_period`. O UC-11 corrige valores atuais sem exigir `correctedBy`/`correctionReason` no período; usar comandos autorizados e revisão. |

### Entregas, pesagens, análises, valores e ficheiros

| Mock P5 | Schema | Diferença e consequência |
|---|---|---|
| `Delivery`: campanha, `tripNumber`, `sources[]`, motorista, veículo, destino, saída/chegada, estado e motivo | `delivery` + `transport_record` + `olive_batch` | `delivery` contém campanha, destino, estado, chegada/cancelamento; `transport_record` contém motorista, veículo, saída e referência de transporte. Cada origem vira `olive_batch`. O UC-15 não exige `tripNumber`; retirá-lo do contrato persistido. |
| `DeliverySource { area, knownKg?, origin?, variety? }` | `olive_batch { propertyId, parcelId?, collectionOrigin, knownWeightKg? }` | Área, peso e origem encaixam. O UC-15 exige preservar variedade e método de colheita reportados quando conhecidos; acrescentá-los ao lote como texto opcional, sem os inferir da parcela. |
| `WeighingTicket`: referência, cooperativa, data, pesos atribuído/total, percentagem, instantes, duração, penalização, ajustes, evidenceIds | `weighing_ticket` + `ticket_adjustment` + `source_attachment` | Peso atribuído, data, instantes, duração e pesos reportados têm representação. Guardar referência, cooperativa e dados de origem num `sourceMetadata` validado; representar ajustes/penalizações em linhas estruturadas com valor, unidade e estado. MEDIANERIA é fonte informativa, não um segundo cálculo do peso. |
| `Analysis { reference?, entity?, analysisDate?, yieldPct? }` | `yield_analysis { deliveryId, yieldPercentage, analysisDate?, sourceMetadata? }` | `yieldPercentage` é obrigatório na base. Guardar referência/entidade em `sourceMetadata` validado e usar `analysisDate` existente. Resultado sem rendimento fica como draft local, sem linha aceite. |
| `CooperativeValue { amountEur?, reportedDate?, classification, sourceRef?, notes? }` | `ticket_valuation { ticketId, amount, currency, valuationStatus }` | Montante, moeda e estado provisório/final têm correspondência. UC-18 exige data do reporte e permite referência/observações; acrescentar `reportedDate`, `sourceReference` e `observations`. `reportedDate` fica nullable na base para preservar valuations históricas sem inventar a data, mas é obrigatório em novos comandos. Sem montante não existe valuation persistida. |
| `EvidenceFile { kind, fileName, mimeType, sizeBytes, url, upload }` | `stored_file` + `source_attachment` | Nome, MIME, tamanho, storage key e hash pertencem ao ficheiro. `url` não deve ser fonte de verdade; o backend deve emitir URL/acesso ao armazenamento. `pending`/`failed` são estado de upload do cliente, não colunas de `stored_file`. Evidência ligada a ticket/análise/valuation é uma relação `source_attachment`. Os binários não são dados SQL. |

## Inventário dos dados de exemplo e casos a validar

Os fixtures descrevem dois workspaces; seis utilizadores (cinco no principal e um no secundário); seis propriedades; onze parcelas; seis campanhas (cinco no principal e uma no secundário); 28 trabalhadores; planos, presenças, períodos de trabalho, entregas, tickets, análises, valores e dez ficheiros de evidência.

Os casos que exercitam o mock mas não correspondem diretamente a registos completos incluem:

- worker sem telefone/documento (casos de validação; UC-07 exige os campos antes da criação, também offline) e identificação possivelmente duplicada (avisar, nunca fundir automaticamente);
- `awaiting` na attendance;
- períodos planeados sem horas/tarefa e períodos reais abertos ou sem tarefa;
- `correctedBy`/`correctionReason` no período de trabalho;
- ticket/analysis/value com valores obrigatórios desconhecidos;
- ficheiros pendentes/falhados e URLs locais;
- elementos em `local`, `sending` e `review`.

Estes casos devem ser representados como drafts/estados de UI, erros de validação ou casos de sincronização definidos pelo domínio. Não se devem falsificar como registos aceites na base.

## Decisões de alinhamento para o plano

As decisões abaixo seguem os casos de uso e regras do relatório (UC-05 a UC-18, BR-018, BR-020 e BR-038). Foram a base para os contratos e a migration inicial do commit `d4e5566`; as restantes decisões continuam a orientar o trabalho das fases seguintes.

### Manter, mapear ou retirar

| Campo/estado dos mocks | Decisão | Destino |
|---|---|---|
| `Property.municipality` | Mapear para o conceito de localização textual; não criar um campo separado para município. | Usar `textualLocation` no contrato de escrita/leitura. |
| `Property.archived`, `Worker.active`, `Campaign.archived` | Não são estados independentes. | Derivar a apresentação de `archivedAt`. |
| `Campaign.coverage[]` | Manter como modelo conveniente de leitura, não como forma de persistência. | Converter para linhas normalizadas de `campaign_coverage`. |
| `Worker.isDriver` | Retirar do perfil do trabalhador; ser motorista é uma relação da viagem. | O `driverWorkerId` pertence ao transporte da entrega. |
| `Delivery.createdAt` | Não aceitar como dado introduzido pelo utilizador. | Usar o timestamp gerado pelo servidor. |
| `Attendance.status = awaiting` | Não é uma decisão de presença persistida. | Representar como ausência de linha `daily_attendance` para a pessoa esperada/selecionada; persistir apenas `present` ou `absent`. |
| Worker incompleto | A criação exige nome, telefone e identificação, também quando criada offline. `NIF` e passaporte dos fixtures são `Other`, com descrição que conserva o tipo original; país e número mantêm-se como texto. | Validar os campos antes de criar a proposta offline; não alargar o enum da base. `officialIdDescription` é obrigatório para `other`. |
| Períodos de trabalho sem fim/tarefa | A atribuição pode existir sem horas completas; um período real persistido exige início, fim, tarefa e fuso de captura. | Manter incompletude como estado local da atribuição/proposta; não gravar um `work_period` inválido. |
| `PlanAssignment.breakMinutes` | Não satisfaz UC-08 A14/BR-020, que exigem intervalo e tratamento explícito. | Capturar início, fim e `countsAsWork`, correspondendo a `planned_break`/`work_break`; não inferir um intervalo a partir só da duração. |
| `SyncState` e estado de upload | São estados do cliente, não colunas de domínio. | Manter na outbox/estado de ficheiro local; a aceitação central vem da resposta do servidor. |
| `WorkPeriod.correctedBy` e `correctionReason` | Não fazem parte do registo de domínio exigido pelo UC-11. A correção é um comando autorizado sobre os valores atuais; não foi definido histórico permanente de campos. | Retirar do contrato da entidade. O ator vem da sessão autenticada e a revisão protege alterações concorrentes. |

### Campos sem equivalente: decisão de produto

| Campo dos mocks ou do ecrã | Decisão | Alteração necessária |
|---|---|---|
| `Property.notes` | Não consta do UC-05 nem dos requisitos consultados; não deve ser introduzido como metadado genérico. O fixture contém até texto apresentado como código de portão, que não deve ser tratado como dado de propriedade. | Retirar do contrato P5 de propriedade e não persistir. |
| `WorkPlan.notes` | Não consta do UC-08; não deve ser confundido com observações de trabalho ou fonte. | Retirar do contrato P5 de plano. |
| `Campaign.plannedEnd` | UC-06 pede data de início planeada, não data de fim planeada. | Retirar do contrato persistido/UI de campanha; não criar coluna. |
| `Delivery.tripNumber` | UC-15 identifica uma viagem por entrega, sem exigir numeração manual. Referências do talão e do documento de transporte são conceitos distintos. | Retirar do contrato persistido; usar a identidade da entrega e as referências de origem existentes. |
| `Worker.notes` | Ao contrário das notas de propriedade/plano, UC-07 pede notas opcionais no perfil do trabalhador. | Acrescentar `notes` opcional a `worker`, com migração forward e autorização de consulta/edição do perfil. |
| Variedade e método de colheita da origem | UC-15 pede que sejam registados quando conhecidos; `olive_batch` atualmente não tem estes campos. Não inferir variedade a partir da parcela. | Acrescentar campos opcionais `reportedVariety` e `harvestingMethod` a `olive_batch`, preservando o valor reportado como texto. |
| Referência, entidade e data da análise | UC-17 exige estes dados quando disponíveis; a data já tem coluna e `sourceMetadata` existe para a referência/entidade. | Manter `analysisDate`; armazenar referência e entidade num objeto `sourceMetadata` validado, sem criar colunas duplicadas. Sem rendimento conhecido, manter draft local e não gravar análise aceite. |
| Referência, cooperativa, linha/amostra, MEDIANERIA e contexto do talão | UC-16 exige preservar os factos da fonte; o schema oferece `sourceMetadata` e `reportedWeights`. MEDIANERIA não altera novamente o peso atribuído. | Definir um formato tipado/validado para `sourceMetadata`; representar penalizações como `ticket_adjustment` com valor, unidade e estado reportado, sem calcular ou deduzir tarifas. |
| Data, referência de fonte e observações do valor da cooperativa | UC-18 pede data do reporte; referência e observações são opcionais. `ticket_valuation` não tem estes campos. | Acrescentar `reportedDate` nullable fisicamente (as linhas históricas não têm uma data de origem segura), `sourceReference` e `observations` opcionais a `ticket_valuation`, com migração forward. Exigir `reportedDate` nos novos comandos. Um valor sem montante fica como draft local/“sem valor reportado”, não como valuation persistida. |
| `EvidenceFile.url` e `upload` | URL e estado de upload não são a identidade do ficheiro nem prova de disponibilidade central. | Persistir metadados em `stored_file`, conteúdo no armazenamento privado e relação em `source_attachment`; o backend controla o acesso ao ficheiro. |

As extensões — notas do trabalhador, variedade/método de colheita da origem e campos de reporte do valor — foram implementadas na migration forward `20261229010000_p5_domain_contracts`, com validação inicial nos contratos partilhados. Os DTOs/endpoints ainda têm de aplicar esses contratos no backend; migrações já aplicadas não se editam. Os restantes campos sem requisito explícito saem do contrato de produção, não são escondidos em JSON.

## Conclusão

O schema cobre a maior parte do domínio funcional P5, mas os tipos mock são modelos de ecrã e não contratos persistíveis. As decisões acima fecham a correspondência para o plano: drafts e estado de sincronização ficam no cliente; os registos centrais seguem os requisitos e relações do modelo; e as extensões de schema limitam-se aos dados de negócio explicitamente pedidos. As decisões e a fundação inicial já estão refletidas no plano geral `02-plano-alinhamento-p5.md` e no plano API `03-plano-api-p5-1.md`. O próximo trabalho é implementar uma fatia de API autenticada e testada, não voltar a decidir os mesmos campos.

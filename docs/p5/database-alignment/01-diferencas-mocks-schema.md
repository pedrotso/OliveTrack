# P5: diferenças entre os mocks e o schema da base de dados

## Objetivo e âmbito

Este documento compara o contrato de dados usado pelas screens P5 com o schema PostgreSQL/Prisma existente. O objetivo é orientar a alteração do P5 para que a interface e os seus modelos usem os conceitos e as regras da base de dados, em vez de criar um SQL que apenas copie os mocks para tabelas com significado diferente.

### Referências analisadas

- Mocks e tipos P5: `frontend/src/mocks/types.ts` e `frontend/src/mocks/fixtures/`.
- Acesso aos dados no frontend: `frontend/src/data/` e `frontend/src/offline/`.
- Schema atual: `backend/prisma/schema.prisma` na referência local `origin/main` (`601f56b`).
- Módulos da API: `backend/src/modules/`.

O checkout de trabalho analisado está em `feature/p5-mobile-ui` (`eea1139`), três commits atrás da referência remota dessa branch. O schema de referência é o da `origin/main`, pois é essa versão que contém as migrações aplicadas à base local descrita na conversa. Os endpoints dos módulos P5 têm controllers e services registados, mas os controllers inspecionados não expõem rotas CRUD. Portanto, adaptar o frontend ao schema também exige contratos e operações API; o schema, por si só, não disponibiliza dados às screens.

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
| `Property`: `name`, `municipality`, `declaredAreaHa`, `archived`, `notes` | `property`: `name`, `textualLocation`, `declaredAreaHa`, `oliveVarieties`, `archivedAt`, `createdByUserId`, timestamps, `revision` | `municipality` não tem coluna própria; pode ser parte de `textualLocation`. `archived` deve ser calculado a partir de `archivedAt`. `notes` não tem equivalente. Se a UI precisa de notas persistentes, é preciso decidir uma alteração de schema/API antes de remover esse campo do modelo. |
| `Parcel`: `propertyId`, `name`, `declaredAreaHa`, `variety`, `archived` | `parcel`: `workspaceId`, `propertyId`, `name`, `declaredAreaHa`, `oliveVarieties` JSON, `archivedAt`, timestamps e revisão | A variedade passa a `oliveVarieties`; arquivo é timestamp. Relações usam `workspaceId` e constraints compostas para impedir cruzar workspaces/propriedades. |
| `Campaign`: `plannedStart`, `plannedEnd`, `actualStart`, `actualEnd`, `status`, `coverage[]`, `archived` | `harvest_campaign` + `campaign_coverage` | `plannedStart` corresponde a `plannedStartDate`; `actualStart`/`actualEnd` e status têm correspondência. **Não existe `plannedEndDate`** no schema atual. Cobertura é normalizada em uma linha por propriedade/parcela; `parcelId = null` representa propriedade inteira. Arquivo é `archivedAt`. |
| `CampaignCoverage { propertyId, parcelIds: ID[] | null }` | `campaign_coverage { campaignId, propertyId, parcelId? }` | Uma cobertura de todas as parcelas vira uma linha com `parcelId` nulo. Uma cobertura parcial vira várias linhas, uma por parcela. O array não pode ser gravado como uma coluna. |
| `CampaignStatus`: `planned`, `in_progress`, `closed` | enum Prisma `CampaignStatus` | Valores alinhados. A UI ainda deve usar as datas/estado retornados pela API e respeitar regras de transição do backend, em vez de editar qualquer campo livremente. |

### Trabalhadores, planeamento, presenças e trabalho

| Mock P5 | Schema | Diferença e consequência |
|---|---|---|
| `Worker`: `fullName`, `phone?`, `idNumber?`, `idDocumentType?`, `country?`, `isDriver`, `canOperateMachinery`, `active` | `worker`: `fullName`, `telephone`, `officialIdType`, `officialIdCountry`, `officialIdNumber`, `officialIdDescription?`, `fiscalId?`, `capabilityDescription?`, `canOperateMachinery`, `archivedAt` | A base exige telefone e documento oficial (tipo, país e número). Mock permite telefone/documento ausentes. Enum da base aceita `dni`, `nie`, `other`; mocks incluem `NIF`, `passport` e `other`, exigindo uma decisão de representação e validação. `isDriver` não é atributo de `worker`; motorista é associado no transporte. `active` deriva de `archivedAt`. Campos fiscais/descrição da base não aparecem no mock. |
| `WorkPlan { campaignId, date, assignments[], notes? }` | `work_plan` + `planned_assignment` + `planned_work_period` + `planned_break` | Plano é por campanha/data. Cada trabalhador/área é uma atribuição; períodos planeados e pausas são tabelas próprias. `notes` não tem campo no modelo atual. `task` e horas são dados dos períodos, não atributos da atribuição em bloco. |
| `PlanAssignment { workerId, area, task?, start?, end?, breakMinutes? }` | `planned_assignment` + filhos `planned_work_period` e `planned_break` | `area` divide-se em `propertyId` e `parcelId?`; período tem timestamps completos e `captureTimezone`; pausa guarda início/fim e `countsAsWork`, não só minutos totais. É necessário definir a conversão de `breakMinutes` em intervalo, ou mudar o formulário para capturar início/fim. |
| `AttendanceStatus = awaiting | present | absent` | enum `AttendanceStatus = present | absent` em `daily_attendance` | `awaiting` não é valor persistível. Deve significar “ainda não existe decisão” (ausência de registo) ou ser explicitamente modelado no domínio/API; não deve ser enviado como enum inválido. |
| `Attendance { workerId, date, status }` | `daily_attendance { workerId, workDate, attendanceStatus }` | Há correspondência direta para `present`/`absent`, com unicidade trabalhador/data/workspace. |
| `WorkPeriod { campaignId, workerId, date, area, task?, start, end?, breaks[], correctedBy?, correctionReason? }` | `actual_work_assignment` + `work_period` + `work_break` | A base liga um registo de trabalho à attendance e assignment (campanha, área e trabalhador); período exige `actualStart`, `actualEnd`, `captureTimezone` e `taskCode`. Pausas são linhas separadas. Não há campos diretos para `correctedBy` nem `correctionReason`; `task` nula/período aberto são incompletos e não podem ser persistidos em `work_period` como estão. Correções precisam do fluxo/regra de backend correspondente. |

### Entregas, pesagens, análises, valores e ficheiros

| Mock P5 | Schema | Diferença e consequência |
|---|---|---|
| `Delivery`: campanha, `tripNumber`, `sources[]`, motorista, veículo, destino, saída/chegada, estado e motivo | `delivery` + `transport_record` + `olive_batch` | `delivery` contém campanha, destino, estado, chegada/cancelamento. `transport_record` contém motorista, veículo, saída e referência de transporte. Cada origem vira `olive_batch` com propriedade/parcela/origem/peso. `tripNumber` não tem coluna direta. Deve ser removido/derivado ou adicionado deliberadamente ao schema. |
| `DeliverySource { area, knownKg?, origin?, variety? }` | `olive_batch { propertyId, parcelId?, collectionOrigin, knownWeightKg? }` | A área e peso encaixam. `origin` está guardado como texto no schema; `variety` da origem não existe no batch e pode ser inferida da parcela apenas quando isso for correto. |
| `WeighingTicket`: referência, cooperativa, data, pesos atribuído/total, percentagem, instantes, duração, penalização, ajustes, evidenceIds | `weighing_ticket` + `ticket_adjustment` + `source_attachment` | Peso atribuído, data, instantes e duração têm campos. Pesos reportados suportam JSON (`reportedWeights`); metadados suportam contexto da origem. `reference`, `cooperative`, `sharecropPct`, `penaltyIncluded` e texto livre de ajustes não têm colunas equivalentes com a mesma semântica. Ajustes normalizados têm tipo/valor/unidade. |
| `Analysis { reference?, entity?, analysisDate?, yieldPct? }` | `yield_analysis { deliveryId, yieldPercentage, analysisDate?, sourceMetadata? }` | `yieldPercentage` é obrigatório na base, mas o mock permite `null`; drafts sem rendimento não são análise persistida. Referência/entidade podem ser metadados de origem se tiverem significado de documento, não campos de negócio equivalentes. |
| `CooperativeValue { amountEur?, reportedDate?, classification, sourceRef?, notes? }` | `ticket_valuation { ticketId, amount, currency, valuationStatus }` | Montante, moeda e estado provisório/final têm correspondência. `amount` é obrigatório na base e o mock permite desconhecido. Data, referência e notas não têm campos diretos. Valores sem montante são drafts, não valuations completas. |
| `EvidenceFile { kind, fileName, mimeType, sizeBytes, url, upload }` | `stored_file` + `source_attachment` | Nome, MIME, tamanho, storage key e hash pertencem ao ficheiro. `url` não deve ser fonte de verdade; o backend deve emitir URL/acesso ao armazenamento. `pending`/`failed` são estado de upload do cliente, não colunas de `stored_file`. Evidência ligada a ticket/análise/valuation é uma relação `source_attachment`. Os binários não são dados SQL. |

## Inventário dos dados de exemplo e casos que precisam de decisão

Os fixtures descrevem dois workspaces; seis utilizadores (cinco no principal e um no secundário); seis propriedades; onze parcelas; seis campanhas (cinco no principal e uma no secundário); 28 trabalhadores; planos, presenças, períodos de trabalho, entregas, tickets, análises, valores e dez ficheiros de evidência.

Os casos que exercitam o mock mas não correspondem diretamente a registos completos incluem:

- worker sem telefone/documento e trabalhador com documento repetido;
- `awaiting` na attendance;
- períodos planeados sem horas/tarefa e períodos reais abertos ou sem tarefa;
- `correctedBy`/`correctionReason` no período de trabalho;
- ticket/analysis/value com valores obrigatórios desconhecidos;
- ficheiros pendentes/falhados e URLs locais;
- elementos em `local`, `sending` e `review`.

Estes casos devem ser representados como drafts/estados de UI, erros de validação ou casos de sincronização definidos pelo domínio. Não se devem falsificar como registos aceites na base.

## Conclusão

O schema cobre a maior parte do domínio funcional P5, mas os tipos mock não são coerentes campo a campo. O trabalho de alinhamento deve começar por contratos compartilhados/DTOs e operações API, depois adaptar hooks, formulários, listas e estado offline. Onde a UI exige dados sem equivalente (por exemplo, notas de propriedade, fim planeado de campanha ou número da viagem), é preciso decidir explicitamente se o conceito sai da UI, é derivado, passa a metadado, ou requer migração de schema. Esse levantamento é a entrada para os planos em `02-plano-alinhamento-p5.md` e `03-plano-api-p5-1.md`.

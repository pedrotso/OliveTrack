# Plano da API P5.1: propriedades, campanhas, trabalhadores e planeamento

## Objetivo

Definir o trabalho necessário para ligar as screens P5.1 à base PostgreSQL através da API NestJS, usando a autenticação e autorização já existentes na `main` e integrando os comandos com o sistema de sincronização offline.

Este documento é um plano, não uma especificação final de rotas nem uma implementação. Nomes de endpoints e payloads abaixo são propostas para orientar a discussão; os contratos finais devem ser definidos em conjunto com os tipos compartilhados, regras de domínio e plano geral de alinhamento P5.

## Estado em 2026-12-29

- [x] Decisões de alinhamento de dados do documento 01 e plano geral do documento 02 atualizados.
- [x] Fundação inicial de schemas/tipos partilhados em `shared/src/p5.ts` e migration `20261229010000_p5_domain_contracts` implementadas no commit `d4e5566`.
- [x] A fatia vertical de trabalhadores tem handlers Nest, DTOs ligados aos schemas partilhados, operações Prisma e testes.
- [x] A fatia de propriedades/parcelas tem handlers Nest, DTOs ligados aos schemas partilhados, operações Prisma, grants e testes.
- [x] A fatia de campanhas/coberturas tem handlers Nest, DTOs ligados aos schemas partilhados, operações Prisma, grants scoped e testes.
- [x] API online de planeamento implementada com leitura por workspace/campanha/intervalo e gravação diária transacional com revisão otimista.
- [x] Login real e repository frontend ligados às APIs de propriedades, parcelas, campanhas, trabalhadores e planeamento; mock mode de desenvolvimento mantido.
- [ ] Os restantes domínios P5 ainda não têm handlers CRUD/DTOs ligados aos schemas; auth/workspace têm de ser aplicados por endpoint.
- [ ] Screens de trabalho, presenças, entregas e os restantes domínios ainda dependem de APIs por implementar.
- [x] Fatias de trabalhadores, propriedades/parcelas e campanhas/coberturas implementadas, incluindo autorização e revisão otimista.
- [x] API online de campanhas/coberturas e planeamento implementada. O próximo passo é cobrir APIs dos domínios restantes e desenhar sync; a ligação atual não implementa sincronização offline.

## Estado atual verificado

- `backend/src/modules/auth/auth.controller.ts` expõe registo, verificação de email, login/logout, `/auth/me`, revalidação e password. Rotas privadas usam `AuthGuard` e recebem `AuthenticatedRequest` com sessão/identidade.
- `backend/src/modules/workspace/access-policy.guard.ts` valida UUID do workspace, autenticação e membership/owner/grant. Decorators disponíveis: `RequireWorkspaceOwner`, `RequireWorkspaceMember` e `RequireWorkspaceOperation`.
- `backend/src/modules/auth/auth.permissions.ts` já define operações relevantes: `property.consult`, `parcel.consult`, `campaign.consult`, `worker.consult`, `work_plan.consult`, `work_plan.create`, `work_plan.edit`; e operações privilegiadas `property.manage`, `parcel.manage`, `worker.create`, `worker.update`, `campaign.create`, `campaign.coverage.manage`, `campaign.lifecycle.manage`.
- `backend/src/modules/worker/`, `property/`, `campaign/` e `planning/` implementam handlers/serviços de domínio.
- `backend/src/modules/sync/sync.controller.ts` só injeta o service; `sync.service.ts` está vazio.
- As tabelas Prisma para identidade, grants, propriedades, parcelas, campanhas, cobertura, trabalhadores, planos, atribuições e períodos planeados existem na `origin/main` usada como referência. A branch `fix/p5-database-api-plan` também adiciona notas do trabalhador, variedade/método reportados em lotes e metadados da data/referência/observações de valuation.
- A implementação local do P3.3 cobre IndexedDB e outbox no browser, mas o documento `docs/p3.3-offline-storage.md` descreve P4.2 como consumidor futuro. Não há endpoint de push/pull funcional no módulo sync atual.
- O commit `d4e5566` adiciona contratos Zod/tipos partilhados iniciais. Estes ainda não substituem todos os tipos mock nem são usados como DTOs dos controllers Nest.

Consequência: login e os domínios de propriedades/parcelas, campanhas/coberturas, trabalhadores e planeamento usam a API online. Trabalho, presenças, entregas e sync servidor-cliente continuam por implementar.

## Arquitetura proposta

### Caminho de uma operação online

1. A screen chama um hook de domínio do frontend.
2. O hook chama um client de API tipado (diretamente ou através do repository de domínio).
3. O Nest valida sessão com `AuthGuard`.
4. `AccessPolicyGuard` valida `workspaceId`, membership ativa e a operação/grant aplicável; para operações por propriedade, também valida `propertyId`.
5. DTO/schema Zod valida conteúdo, tipos e limites.
6. O service aplica regras e usa Prisma numa transação quando altera várias tabelas.
7. A resposta retorna o agregado de leitura que a UI precisa e a revisão persistida pelo servidor.
8. A query cache é invalidada/atualizada; não se marca a alteração como aceite antes da resposta do servidor.

### Caminho offline

1. O frontend valida e guarda proposta local e envelope de outbox de forma atómica.
2. Ao voltar a estar online, o cliente envia operações pela ordem de dependências, mantendo `operationId` constante em retries.
3. O servidor autentica cada pedido, autoriza cada operação no workspace/propriedade e processa de forma idempotente.
4. Uma operação aceite retorna revisão do servidor. Erros de validação/autorização são rejeições; revisão base desatualizada é conflito; falha de transporte/resultado incerto não deve ser apresentada como rejeição definitiva.
5. O cliente atualiza o outbox e aplica snapshot/feed sem substituir propostas que ainda estejam abertas.

O formato exato de push/pull e a política de snapshot devem ser aprovados em conjunto com P4.2. Não se deve implementar uma segunda lógica de sync independente dentro de cada controller P5.

## Grupos de endpoints a desenhar

Os exemplos são caminhos candidatos e podem mudar. Todas as rotas privadas devem estar sob `/api`, incluir workspace explícito e usar o utilizador de `req.auth`; nunca aceitar `userId` como autoridade enviada pelo cliente.

### Propriedades e parcelas

- `GET /workspace/:workspaceId/properties` — propriedades visíveis ao utilizador, com paginação/filtros se necessários; devolver resumo consistente com grants.
- `GET /workspace/:workspaceId/properties/:propertyId` — detalhe com parcelas e revisão.
- `POST /workspace/:workspaceId/properties` — criar propriedade; a implementação inicial restringe criação ao owner, pois grants atuais são scoped a uma propriedade existente.
- `PATCH /workspace/:workspaceId/properties/:propertyId` — editar campos suportados e validar `baseRevision`/revisão.
- `POST /workspace/:workspaceId/properties/:propertyId/archive` (ou ação equivalente acordada) — arquivar sem apagar histórico.
- `GET/POST /workspace/:workspaceId/properties/:propertyId/parcels`, `PATCH .../:parcelId` e `POST .../:parcelId/archive` — gerir parcelas sob a propriedade pai autorizada.

Os campos finais devem refletir o schema: `textualLocation`, `declaredAreaHa`, `oliveVarieties` e `archivedAt`. `municipality`/`notes` do mock só permanecem se houver decisão de contrato/schema.

#### Implementado nesta fatia

- DTOs Nest usam schemas compartilhados de leitura, criação, patch e arquivo; `declaredAreaHa` é serializado como decimal string e `oliveVarieties: null` como SQL `NULL`.
- Managers só consultam propriedades com `property.consult`; alterações exigem `property.manage` no `propertyId`. Parcelas são limitadas ao pai e usam `parcel.consult`/`parcel.manage` no mesmo `propertyId`; IDs de parcelas de outro pai não são aceites.
- Criação de propriedade é owner-only. Criar parcelas exige `parcel.manage` e propriedade existente/não arquivada. Edições usam `baseRevision`; arquivos são soft archive.
- `property.spec.ts` cobre autorização, escopo do pai, serialização, revisão e arquivo; `property.integration.test.cjs` exercita HTTP e persistência PostgreSQL, incluindo respostas negativas; `p5-contracts.test.ts` verifica defaults e patches vazios.
- `npm run test:integration -w backend` executa estes cenários e o smoke de health contra `TEST_DATABASE_URL`, que deve ser uma base descartável com migrations aplicadas.

### Campanhas

- `GET /workspace/:workspaceId/campaigns` e `GET /workspace/:workspaceId/campaigns/:campaignId` — lista/detalhe, com cobertura carregada como relação.
- `POST /workspace/:workspaceId/campaigns` — criar campanha com datas/estado inicial e cobertura válida.
- `PATCH /workspace/:workspaceId/campaigns/:campaignId` — alterar campos editáveis e coberturas usando revisão.
- Ações de ciclo de vida distintas, por exemplo start/close, protegidas por `campaign.lifecycle.manage` e validadas pelo service.

Cobertura total de propriedade e cobertura de parcelas específicas devem ser representadas pelas linhas de `campaign_coverage`. A API valida que propriedade/parcela/campanha pertencem ao mesmo workspace, que as parcelas pertencem à propriedade e que não há combinações duplicadas/incoerentes.

#### Implementado nesta fatia

- `GET /workspace/:workspaceId/campaigns` e `GET .../:campaignId` aplicam `campaign.consult`; resultados de managers limitam as campanhas e linhas de cobertura às propriedades autorizadas.
- `POST` requer `campaign.create` e `campaign.coverage.manage` em cada propriedade coberta. `PATCH` usa `baseRevision`, só permite editar campanhas planeadas e requer `campaign.coverage.manage` em toda a cobertura atual e proposta.
- Alterações de cobertura e campos da campanha são transacionais. A cobertura exige pelo menos uma entrada, não admite duplicados nem a combinação de propriedade inteira com parcelas da mesma propriedade.
- Cada propriedade e parcela é validada no workspace; recursos ausentes, arquivados ou parcelas de outra propriedade são rejeitados. Start/close são operações separadas e exigem `campaign.lifecycle.manage` em toda a cobertura; start/close e edição respeitam a revisão.
- `campaign.spec.ts`, `p5-contracts.test.ts` e `campaign.integration.test.cjs` cobrem fluxos aceites e recusados, incluindo grants incompletos, exposição parcial de cobertura, parcela errada, revisão obsoleta e lifecycle inválido.
- `npm run test:integration -w backend` executa os testes de campanhas, propriedades/parcelas e health contra uma base descartável migrada por PostgreSQL 16.

### Trabalhadores

- `GET /workspace/:workspaceId/workers` e `GET /workspace/:workspaceId/workers/:workerId` — consultar apenas os trabalhadores acessíveis.
- `POST /workspace/:workspaceId/workers` — criação validada com operação `worker.create`.
- `PATCH /workspace/:workspaceId/workers/:workerId` — edição com `worker.update` e revisão base.
- Ação de arquivar/reativar explícita, conforme domínio; não eliminar trabalhador com histórico.

Os DTOs devem corresponder a `fullName`, `telephone`, `officialIdType`, `officialIdCountry`, `officialIdNumber`, `officialIdDescription`, `fiscalId`, `capabilityDescription`, `notes` e `canOperateMachinery`. Aplicar as decisões do documento 01: `notes` é opcional e específico do perfil; `NIF`/passaporte mapeiam para `other` com descrição; `isDriver` pertence ao transporte. Verificação de duplicados deve considerar regras reais no servidor e não tratar o status mock `review` como coluna.

#### Implementado nesta fatia

- `GET /workspace/:workspaceId/workers` e `GET /workspace/:workspaceId/workers/:workerId`, `POST` de criação, `PATCH` de edição com `baseRevision` e `POST /:workerId/archive`.
- DTOs Nest validam os comandos/respostas com `@app/shared`; as edições validam a identidade resultante e usam revisão otimista.
- Owners podem consultar todos os trabalhadores do workspace. Managers precisam de membership ativa, grant da operação em pelo menos uma propriedade do workspace e entrada de `WorkerAvailability` para cada trabalhador consultado/editado; a criação autorizada atribui o novo trabalhador ao manager criador.
- `Worker.notes` é devolvido apenas no perfil autorizado pela mesma política de `worker.consult`/disponibilidade; não há grant específico de campo no catálogo atual. O modelo Worker não tem relação com propriedade, por isso o grant da operação habilita a capacidade e `WorkerAvailability` restringe os registos.
- Arquivar define `archivedAt` e incrementa revisão, sem apagar o trabalhador nem relações históricas.
- `worker.spec.ts` cobre autorização, disponibilidade, notas, criação, edição/revisão e arquivo. Os restantes cenários de integração PostgreSQL permanecem por fazer.

### Planeamento

- `GET /workspace/:workspaceId/plans?campaignId=&from=&to=` — devolver planos e atribuições para o intervalo/campanha permitidos.
- `GET /workspace/:workspaceId/plans/:planId` — plano e relações associadas.
- `PUT /workspace/:workspaceId/campaigns/:campaignId/plans/:workDate` (ou `POST` + `PATCH`) — criar/substituir o plano diário de modo idempotente, protegendo a unicidade workspace/campanha/data.
- Operações de atribuição e períodos planeados: guardar/remover trabalhadores e áreas; guardar períodos planeados e pausas com timezone de captura.
- Consultas de referência para os ecrãs: campanhas ativas, propriedades/parcelas incluídas e trabalhadores acessíveis.

#### Implementado nesta fatia

- `GET /workspace/:workspaceId/plans` aceita filtros de campanha e intervalo; `GET .../plans/:planId` devolve o plano visível; `PUT .../campaigns/:campaignId/plans/:workDate` cria ou atualiza o agregado diário.
- O save verifica workspace, campanha, cobertura, propriedade/parcela/trabalhador ativos, disponibilidade do manager, permissões por propriedade e conflitos de períodos. Usa transação, `baseRevision` e impede alterar planos de campanhas fechadas.
- Managers recebem apenas atribuições no seu âmbito. Ao guardar, atribuições fora do âmbito são preservadas pelo servidor.
- O frontend transforma horários no fuso de negócio do workspace, guarda pausas explícitas e usa os endpoints de plano; o modo de desenvolvimento continua a usar fixtures locais.
- A origem “usar trabalho real” fica indisponível enquanto a API de trabalho não existir. Sync/offline e restantes domínios não fazem parte desta implementação.

A gravação tem de ser transacional quando atualiza plano, atribuições, períodos ou pausas. Deve verificar campanha, trabalhador e área no mesmo workspace, cobertura da campanha, estado ativo do trabalhador e conflitos/duplicados conforme regras de negócio.

## Autenticação e autorização

- Usar `AuthGuard` em toda rota de domínio privada. Usar `req.auth.user.id` e o contexto de sessão para atribuir `createdByUserId` e registar o ator.
- Usar `AccessPolicyGuard` com decorators existentes. Consulta exige operação `*.consult`; mudanças exigem a operação específica, por exemplo `property.manage`, `campaign.create`, `campaign.coverage.manage`, `worker.create/update`, `work_plan.create/edit`.
- Hoje `RequireWorkspaceOperation` aceita um parâmetro de propriedade. Para criação de propriedade, que ainda não tem `propertyId`, é necessário verificar como a política de criação se relaciona com grants por propriedade; pode exigir owner-only, uma regra específica ou extensão controlada do guard. Não contornar isto usando apenas `RequireWorkspaceMember`.
- Validar que o recurso e todas as relações do payload pertencem ao `workspaceId` autorizado. Um UUID válido não prova acesso.
- A autorização de leitura e gravação deve respeitar grants por propriedade. Listagens não devem devolver propriedades/trabalhadores/campanhas fora do âmbito do membership.
- Reutilizar o catálogo de `OPERATION_CODES`; só adicionar códigos através de alteração deliberada do catálogo, defaults, validação e testes de permissões.

## Sync: desenho e responsabilidade

O endpoint de sync deverá ser transversal, não repetido por domínio. A proposta inicial é um contrato de batch push e pull:

- Push recebe `operationId`, `workspaceId`, tipo/comando, entidade e ID, `baseRevision`, payload e dependências.
- A API confirma/rejeita/conflita cada operação individualmente e devolve revisão/record atualizado quando aceite.
- A idempotência é por `operationId`; retry nunca cria duplicado.
- `baseRevision` nula significa create; revisão incompatível deve gerar conflito sem sobrescrever dados.
- O serviço valida dependências e autorização atuais no momento da aplicação. Uma operação criada quando havia acesso não pode passar depois de o grant ter sido revogado.
- Pull usa cursor e devolve alterações autorizadas e marcadores de remoção/acesso reduzido. O cliente não pode inferir remoção a partir de uma lista filtrada sem contrato explícito.
- Respostas precisam distinguir erro permanente, conflito de revisão, resultado incerto e falha transitória.
- Operações de create/update/delete devem chamar os mesmos serviços/regras de domínio das rotas online (ou compartilhar uma camada de comandos), evitando divergência de validação.
- O servidor regista resultado em estruturas de sync existentes, como `sync_operation_outcome`, `sync_change_feed` e cursores compatíveis, segundo a semântica definida pelo P3.3/P4.2.

Endpoints candidatos: `POST /workspace/:workspaceId/sync/push` e `GET /workspace/:workspaceId/sync/changes?cursor=...`. A forma final deve incluir limites de batch, ordenação, autorização por item, cursor de retenção e comportamento de repetição. Não reutilizar `SyncState` do mock como estado persistido da operação.

## Alterações de frontend necessárias para consumir a API

O plano de alinhamento em `02-plano-alinhamento-p5.md` detalha os ficheiros por domínio. Para esta API, os pontos de entrada principais são:

- `frontend/src/data/repository.ts`: substituir o CRUD genérico por métodos tipados de domínio/commands.
- `frontend/src/data/hooks.ts` e `queryKeys.ts`: consumir API, tratar revisão/erros e manter chaves isoladas por workspace.
- Criar client HTTP, tratamento de sessão expirada, serialização de datas/decimais e tipos de resposta/erro (pasta sugerida `frontend/src/api/` ou extensão coerente com a arquitetura existente).
- Migrar hooks e lib dos domínios em `frontend/src/features/{properties,campaigns,workers,planning}/` para operações de domínio; componentes continuam a receber view models, que podem ser adaptados dos agregados API sem persistir shape mock.
- `frontend/src/App.tsx`, `data/SessionProvider.tsx` e `data/session.ts`: usar `/auth/me` e a API no modo autenticado; mocks e DevToolbar apenas em dev.
- `frontend/src/offline/`: ligar outbox aos endpoints de sync, atualizar envelopes para comandos finais e converter resultados de servidor para estados do cliente.

## Ficheiros backend previstos

### Serviços de domínio

- Completar `backend/src/modules/property/property.controller.ts` e `property.service.ts`.
- A fatia de campanhas/coberturas está implementada em `backend/src/modules/campaign/`, com controller, DTO, service, grants e testes.
- Completar `backend/src/modules/worker/worker.controller.ts` e `worker.service.ts`.
- Completar `backend/src/modules/planning/planning.controller.ts` e `planning.service.ts`.
- Rever os `*.module.ts` para importar/injetar Prisma e providers de validação necessários, seguindo o módulo existente de autenticação/workspace.

### Contratos, autorização e sync

- Criar schemas/DTOs de entrada e saída por domínio, usando validação Zod compatível com as versões instaladas e respostas sem campos internos sensíveis.
- Reutilizar `auth.guards.ts`, `auth.types.ts`, `auth.permissions.ts`, `access-policy.guard.ts` e `workspace.service.ts`; adaptar catálogo/guard apenas após definir política para criação sem propertyId e autorização item a item em batch.
- Completar `backend/src/modules/sync/sync.controller.ts` e `sync.service.ts`; se necessário separar schemas, processor e cursor/feed services em ficheiros próprios.
- Ligar os módulos ao `PrismaService` partilhado e garantir que `PrismaModule` é importado/exportado nos módulos adequados.
- Rever `backend/src/app.module.ts` apenas se novos módulos/providers globais forem necessários.

## Testes e critérios de aceitação

### Backend

- Testes unitários de cada service: validação, transações, revisão, ações de lifecycle, relações same-workspace e serialização.
- Testes de controller/guards: sem sessão, sem membership, grant insuficiente, grant de outra propriedade, owner e manager autorizado.
- Testes de integração PostgreSQL: CRUD/cobertura/agregados, unicidades, arquivamento e rollbacks quando falha um filho.
- Testes de sync: idempotência, dependências, conflito por `baseRevision`, revogação de grant antes do push, cursores, remoções e replay após falha transitória.

### Frontend

- Hooks/renderização carregam dados do workspace autenticado da API; sem fallback silencioso para dataset mock.
- Forms submetem comandos válidos no schema e mostram erros de campo, conflito/revisão e falta de autorização.
- Alterações online mostram sucesso apenas depois de resposta aceite; alterações offline aparecem como proposta pendente e são reconciliadas pelo resultado do servidor.
- Campanhas, workers e planos respeitam grants/coberturas e nunca cruzam workspace.

### Conclusão da etapa

A API P5.1 pode considerar-se funcional quando propriedades, campanhas/coberturas, trabalhadores e planos são lidos e alterados através da API autenticada, com autorização real, relações persistidas e revisão consistente; e quando as operações offline desses domínios podem ser enviadas e reconciliadas pelo serviço de sync sem duplicação nem sobrescrita silenciosa.

## Dependências e ordem de trabalho

1. [x] Fechar decisões de modelo do documento 01 (campos sem equivalente, drafts e enums).
2. [x] Criar a fundação inicial dos schemas/tipos compartilhados; [ ] completar contratos de leitura/comando por domínio e DTOs Nest.
3. [ ] Confirmar/testar política de grants para criação e âmbito de leitura.
4. [x] Implementar as fatias online de trabalhadores, propriedades/parcelas, campanhas/coberturas e planeamento com autorização e revisão otimista; [ ] aplicar o padrão aos domínios restantes.
5. [x] Integrar login e frontend por domínio para propriedades/parcelas, campanhas/coberturas, trabalhadores e planeamento, mantendo mocks para desenvolvimento.
6. [ ] Implementar batch sync transversal usando as mesmas regras dos comandos online.
7. [ ] Ligar IndexedDB/outbox e validar fluxos online/offline.
8. [ ] Só então desenhar seed SQL contra o modelo e API estabilizados.

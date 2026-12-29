# Handoff — alinhamento P5 com a base de dados/API

**Atualizado:** 2026-12-29
**Branch:** `fix/p5-database-api-plan`
**Último commit publicado:** `95c973bdef8fd83165a0d0e41c65048aa44e8e5c` — `feat(api): implement campaign and coverage slice`
**Estado do commit:** pushed para `origin/fix/p5-database-api-plan`
**Estado verificado antes desta atualização:** worktree limpo e `HEAD` igual a `origin/fix/p5-database-api-plan`. Em 2026-12-29, `origin/main` continua em `f3b3d04` (PR #40); voltar a confirmar antes da próxima implementação.

## Objetivo do trabalho

Alinhar o modelo mock do P5 aos modelos e regras reais Prisma/PostgreSQL sem transformar os mocks num contrato de produção. A decisão é manter estados incompletos/drafts e estado offline no cliente, normalizar relações na API e só aceitar no servidor registos que cumpram os campos obrigatórios.

## O que foi feito

- [x] Revistos os documentos de diferenças mock/schema, plano geral P5 e plano API.
- [x] Fechadas e documentadas decisões de campos sem equivalente, enumerações, relações normalizadas e dados que devem continuar apenas como drafts/estado local.
- [x] Criados schemas Zod e tipos P5 partilhados iniciais em `shared/src/p5.ts`, exportados por `shared/src/index.ts`.
- [x] Mantidos os tipos em `frontend/src/mocks/types.ts` como view models/drafts; primitivas e algumas enumerações agora vêm de `@app/shared`.
- [x] Adicionados os campos Prisma `Worker.notes`, `OliveBatch.reportedVariety`, `OliveBatch.harvestingMethod`, `TicketValuation.reportedDate`, `sourceReference` e `observations`.
- [x] Criada migration forward e rollback `20261229010000_p5_domain_contracts`.
- [x] Preservada compatibilidade: `reportedDate` é nullable para valuations legadas cuja data não pode ser inferida; o schema de criação de novas valuations exige a data.
- [x] Adicionados testes focados de contratos e ampliados testes de migration para dados legados, novos campos e rollback.
- [x] Atualizados os documentos 01, 02 e 03 com a implementação e a ressalva de compatibilidade histórica.
- [x] Criado este handoff e incluído com a API de trabalhadores no commit publicado `b88d1bf`.
- [x] Implementada a fatia vertical online da API de trabalhadores: DTOs Nest ligados aos contratos partilhados, autorização por membership/grant/disponibilidade, `Worker.notes`, operações Prisma e testes.
- [x] Implementada a fatia online de propriedades/parcelas: DTOs Nest ligados aos contratos partilhados, consulta e escrita Prisma com grants scoped, revisão otimista e arquivo.
- [x] Adicionados testes de integração HTTP/PostgreSQL para propriedades/parcelas, incluindo cenários negativos de autorização, escopo de workspace/propriedade, revisão e arquivo.
- [x] `npm run test:integration -w backend` passou (2/2) numa base PostgreSQL 16 descartável com todas as migrations aplicadas; o container temporário foi removido.
- [x] Implementada a fatia online de campanhas/coberturas: consulta filtrada por grants, create/update transacionais, cobertura propriedade/parcela validada e lifecycle start/close com revisão.
- [x] Testes de contratos, service e integração HTTP/PostgreSQL cobrem permissões insuficientes, cobertura parcial de manager, parcela da propriedade errada, revisão obsoleta e transições inválidas.
- [x] `npm run test:integration -w backend` passou (3/3) numa base PostgreSQL 16 descartável com todas as migrations aplicadas; o container temporário foi removido.
- [x] Após a fatia de campanhas: build do backend, typecheck, `npm test` (145 backend e 59 frontend) e integração PostgreSQL (3/3) passaram; container temporário removido.

## Porquê

- Os tipos de `frontend/src/mocks/types.ts` representam a experiência dos ecrãs; não são o modelo relacional da base.
- O schema não tinha alguns dados exigidos pelos casos de uso: notas opcionais de trabalhador, variedade/método reportados por lote e dados de reporte de valuation.
- Preencher uma data inventada em valuations legadas seria incorreto. A coluna pode ser nula para leitura histórica, mas a criação nova exige data.
- Os schemas compartilhados criam uma base de validação comum; não substituem autorização, DTOs Nest, regras de domínio, transações ou validação de payload na API.

## Como foi feito e validado

- Zod 4 já era dependência de `@app/shared`; não foi adicionada dependência.
- A migration é nova e forward-only para ambientes geridos; `rollback.sql` destina-se a bases descartáveis/testes.
- Os testes de integração da migration verificam que uma valuation histórica permanece sem data de reporte, que novos metadados são persistidos e que a migration pode ser revertida/reaplicada.
- Comandos validados:
  - `npm run build`
  - `npm run typecheck`
  - `npm run lint`
  - `npm test`
  - `npm run test:integration -w backend` com `TEST_DATABASE_URL` para base descartável migrada
  - Teste `backend/prisma/tests/remaining_migrations.py` contra PostgreSQL 16 temporário
  - `git diff --check`

## Ficheiros alterados no commit `d4e5566`

| Ficheiro | Alteração | Motivo |
|---|---|---|
| `shared/src/p5.ts` | Novos schemas Zod e tipos partilhados | Centralizar contratos iniciais alinhados com modelos e restrições do domínio |
| `shared/src/index.ts` | Exporta contratos P5 | Disponibilizar API pública do pacote compartilhado |
| `frontend/src/mocks/types.ts` | Reutiliza primitivas/enums comuns, mantendo os view models | Evitar substituir drafts da UI por entidades normalizadas da API |
| `frontend/src/mocks/p5-contracts.test.ts` | Novos testes de identidade, data de valuation e intervalos | Proteger regras de validação introduzidas |
| `backend/prisma/schema.prisma` | Campos P5 aprovados nos modelos | Preservar dados exigidos pelos casos de uso |
| `backend/prisma/migrations/20261229010000_p5_domain_contracts/migration.sql` | Migration forward | Atualizar schema sem editar migrations existentes |
| `backend/prisma/migrations/20261229010000_p5_domain_contracts/rollback.sql` | Rollback para teste/base descartável | Verificar rollback da migration |
| `backend/prisma/tests/remaining_migrations.py` | Fixtures e verificações de forward/preservação/rollback | Testar campos novos sem perder registos antigos |
| `docs/p5/database-alignment/01-diferencas-mocks-schema.md` | Decisões e estado inicial atualizados | Registar correspondência e compatibilidade da data legada |
| `docs/p5/database-alignment/02-plano-alinhamento-p5.md` | Fases e estado da fundação atualizados | Distinguir trabalho concluído de trabalho pendente |

O commit também contém a coautoria Copilot. A mensagem segue o estilo detalhado dos commits P5: título de escopo, descrição do que foi feito e porquê.

## Histórico publicado

- `d4e5566` — contratos P5 partilhados e migration de alinhamento inicial.
- `b88d1bf` — API de trabalhadores e alteração de `.gitignore` (`node_modules`), a pedido do utilizador.
- `27c7305` — API de propriedades/parcelas.
- `95c973b` — API de campanhas/coberturas, testes e atualização dos documentos 01, 02, 03 e deste handoff.
- Os quatro commits foram enviados para `origin/fix/p5-database-api-plan`; não há PR associado confirmado.

## O que falta

- [ ] Rever este handoff e os documentos `01`, `02` e `03` no início da próxima sessão.
- [ ] Confirmar `git status`, branch e se `origin/main` avançou desde `f3b3d04`; preservar alterações locais.
- [ ] Completar contratos compartilhados de leitura, escrita e drafts para os agregados ainda não cobertos e verificar cada schema contra o Prisma. Atenção especial a `sourceMetadata` e aos formatos JSON persistidos.
- [x] Implementar DTOs Nest ligados aos contratos partilhados nos limites da API de trabalhadores.
- [x] Implementar a fatia vertical de trabalhadores: consulta, criação, edição/arquivo, Prisma, workspace/grants, revisão e testes unitários.
- [x] Implementar API online de trabalhadores, propriedades/parcelas e campanhas/coberturas com testes focados.
- [x] Autorizar explicitamente consulta de `Worker.notes`; não assumir que membership basta.
- [x] Implementar API de planeamento e ligar autenticação/repository e screens de propriedades, parcelas, campanhas, trabalhadores e planeamento.
- [ ] Repetir o padrão para presenças, trabalho, entregas e os restantes domínios.
- [ ] Desenhar sync server/client e adaptar outbox/IndexedDB após os comandos online estarem definidos.
- [ ] Especificar o seed SQL apenas quando os contratos/API estiverem estáveis.

## Limites e estado local conhecido

- A API online e o frontend estão ligados para trabalhadores, propriedades/parcelas, campanhas/coberturas e planeamento; os restantes controllers/services P5 continuam sem handlers de domínio. Push/pull de sync também está por implementar.
- Os contratos partilhados são uma fundação inicial; não declarar a Fase 1 completa.
- As screens dos quatro domínios implementados usam o repository online; o modo de desenvolvimento mantém fixtures. Trabalho, presenças e entregas ainda não têm integração API.
- A alteração de `.gitignore` (`node_modules`) foi incluída no commit `b88d1bf` a pedido do utilizador.
- Typecheck de `shared`, `frontend` e `backend` passou após a implementação. Ainda não foi feito build completo, execução de testes, commit ou push desta fatia.
- Os testes PostgreSQL usaram instâncias temporárias isoladas; a base de desenvolvimento ativa não foi usada e os containers foram removidos.

## Prompt para continuar numa nova sessão

> Lê `docs/p5/database-alignment/handoff.md` e os três documentos `01-diferencas-mocks-schema.md`, `02-plano-alinhamento-p5.md` e `03-plano-api-p5-1.md`. Confirma a branch, o estado do worktree e se `origin/main` avançou; preserva alterações locais. Continua com as APIs dos domínios P5 restantes, depois define sync server/client e adapta o outbox/IndexedDB. Mantém explícito que login, propriedades/parcelas, campanhas/coberturas, trabalhadores e planeamento já estão ligados à API online.

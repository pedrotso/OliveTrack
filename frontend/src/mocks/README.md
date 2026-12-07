# Mock data (development only)

Synthetic data for the P5 screens (docs/design/plano-design-p5.md, section 5). It is loaded only when
the dev server runs with `VITE_DEV_SESSION=authenticated`; the production build does not contain it.
All people, document numbers, plates and companies are invented (Q-NFR-03). Emails use `example.test`.

Dates are computed from today's business date in Europe/Madrid, so "today", "yesterday" and the
in-progress campaigns always look current. Ids are fixed UUID-shaped strings (`fixtures/ids.ts`), so
links stay stable across reloads and resets. Unknown values are `null`, never `0`.

## Files

| File | Covers |
|---|---|
| `fixtures/users.ts` | 2 workspaces. 5 users in *Olivar del Norte* (owner first; managers: view only, field work, deliveries + weighing + recording work without correcting it, financial), then the owner of *Finca Las Encinas*. |
| `fixtures/properties.ts` | 5 properties (one archived without parcels, one with unknown area) and 10 parcels on 4 properties (Picual, Hojiblanca, Arbequina, Cornicabra; one archived, one with unknown area and variety). |
| `fixtures/campaigns.ts` | 5 campaigns: 2 planned, 2 in progress, 1 closed; coverage by whole property and by parcels. Campaign 1 is the main one. |
| `fixtures/workers.ts` | 25 workers: 2 inactive, 3 drivers, machinery operators, 1 created offline, all document types, one without document. |
| `fixtures/plans.ts` | Plans for day −2 to +2: multi-area, missing hours and task, a night trip across midnight, a minimal plan. |
| `fixtures/work.ts` | Attendance and work periods for day −4 to today: present, absent, awaiting (today), individual breaks, two areas in one day, missing task, midnight crossing, a corrected period, open periods today. |
| `fixtures/deliveries.ts` | 8 deliveries (in transport, delivered, 1 cancelled; mixed sources; unknown kg), 5 tickets (penalty included / not / unknown; one duration mismatch; one without assigned kg), 5 analyses (one yield unknown), 5 cooperative values (provisional, final, no amount). |
| `fixtures/files.ts` | 10 evidence files (5 PDF, 5 JPG/PNG) linked from tickets, analyses and values; upload pending and failed included. |
| `store.ts` | In-memory store, one set of collections per workspace, simulated latency (250 ms, 0 in test mode). |
| `control.ts` | `setMockOnline`, `setMockLatency`, `resetMockData`, `sendPendingMock`. |
| `DevToolbar.tsx` | "Dev" tab on the right edge: switch user (clears the query cache), simulate offline, send pending, reset. |

## Sync states

Every list of the main workspace has at least one record in each state: `local`, `sending`,
`accepted` and `review`. Files have `uploaded`, `pending` and `failed`. Saving through the repository
increments `revision`, sets `updatedAt`, and sets `sync` to `local` when offline or `accepted` when
online. `sendPendingMock()` turns `local` into `sending`, then into `accepted`; `review` stays.

## Evidence files

`files/` holds the generated PDFs and images and `files/sizes.ts` their byte sizes. To regenerate
(dates printed on them are relative to the day you run it; values match `fixtures/deliveries.ts`):

```sh
cd frontend
node scripts/gen-mock-evidence.mjs
```

They are loaded through lazy `?url` imports behind `import.meta.env.DEV`: a static `?url` import
would make Vite copy them into every production build.

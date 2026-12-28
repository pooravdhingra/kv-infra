# AGENTS.md

## Project

KV Infra Operations OS is a bloat-free CRM for an import/trading business. The current application is version `0.11.0`: a React/Vite operator UI, an Express API, shared Zod schemas and pure business rules, Google Sheets persistence, and an outbound-only Baileys WhatsApp adapter.

Google Sheets remain the human-readable verification layer. The app is the guarded action layer; it must not obscure or replace the workbooks.

## Implemented scope

- Operator and Owner password sessions (same permissions for now).
- Prioritized operations dashboard.
- SKU create, edit, search, archive, OEM-specific numbering, and private mobile creation link.
- Inventory totals, audited manual adjustments, receiving, packing/QA, and warehouse locations.
- Order creation, provisional direct-quantity lines, stock checks, edits, audit-removal of lines, reservations, cancellation, and shipment completion.
- Signed customer-specific single-submit order links with restricted read-only summaries.
- Supplier selection, individual and grouped WhatsApp requests, failed-send retry, confirmation/receipt states, and guarded three-day follow-ups.
- Google OAuth/Sheets connection testing, encrypted local token storage, persisted WhatsApp credentials, and single-container Railway deployment.

Do not expand this into a general client portal, analytics suite, shipping-document system, sticker printer, predictive ordering tool, packing hierarchy, or container optimizer unless the requested change explicitly changes scope.

## Product laws

- `INVENTORY` has exactly one active row per SKU.
- Unpacked and in-packing stock are visible but never available.
- Available quantity equals packed total quantity minus total assigned.
- Receiving increases unpacked quantity only.
- Starting packing moves quantity from unpacked to in-packing.
- Finishing packing moves reconciled complete cartons to packed, returns leftovers to unpacked, and records defects/shortages.
- Assigning stock increases total assigned; cancellation appends a compensating allocation and reverses it.
- Shipping requires every active line to be fully reserved, then consumes matching packed cartons and assigned quantity.
- Business logs are append-only. Never delete business rows; use statuses, compensating events, or notes. SKU deletion is the sole exception and archives Packing Master and Inventory identities with a `DELETED-` prefix.
- Removing an order line marks it `CANCELLED` and detaches related allocations, supplier requests, and packing links without deleting their history.
- Receiving stops a supplier follow-up only when explicitly linked to the exact request/order line and selected by the operator.
- Do not send a duplicate automated follow-up on the same operator-local calendar day.
- Public order links are customer-bound, single-submit capabilities; public responses must never expose inventory, suppliers, allocations, or sheet internals.

## Sheet contracts

Read `SHEETS_CONTRACT.md` before changing sheet integration. Tab names, column order, IDs, formulas, hidden fields, and append/update rules are contracts. New behavior or schema changes must update the relevant root contract in the same change.

## Architecture rules

- Use strict TypeScript.
- Keep business logic in API services or shared pure functions, not React components or route handlers.
- Validate environment variables and external input with Zod.
- Add or update unit tests for calculations and inventory transitions before integration code.
- Keep mutations idempotent where practical. Current idempotency caches are process-local and are not a durable queue.
- Do not hardcode spreadsheet IDs; read them from validated environment variables.
- Never log or commit passwords, OAuth tokens, encryption keys, public-link secrets, customer data, supplier phone numbers, or WhatsApp session files.
- Keep Google Sheets and WhatsApp behind adapters/repositories so either integration can be replaced.
- Preserve readable Sheets formulas and stable business IDs; never use row numbers as durable identity.

## Useful entry points

- Web routes: `apps/web/src/App.tsx`
- API composition: `apps/api/src/app.ts`
- Shared contracts: `packages/shared/src/schemas` and `packages/shared/src/constants/index.ts`
- Sheet adapter: `apps/api/src/modules/sheets/google-sheets.client.ts`
- Operator guide: `HELP.md`
- Local integration setup: `ENVIRONMENT_SETUP.md`

## Verification

Before handing off code, run:

```bash
npm run typecheck
npm test
npm run build
```

Run `npm run format:check` for documentation-wide or formatting-sensitive changes.

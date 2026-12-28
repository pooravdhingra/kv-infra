# KV Infra Operations OS

Version `0.11.0` is a working operator CRM over the company’s Google Sheets and WhatsApp workflow. Sheets remain the readable verification layer; the application provides guarded actions, calculations, audit trails, and a prioritized “what next?” queue.

## What is implemented

- Password sessions for Operator and Owner (currently the same workspace permissions).
- SKU master with OEM-specific IDs, provisional items, editing, archive, and a permanent private mobile form.
- Inventory, receiving, packing/QA, manual corrections, reservations, cancellation, and shipment completion.
- Orders with calculated cartons/quantity/weight/CBM, direct-quantity provisional lines, stock suggestions, later corrections, and append-only line removal.
- Supplier requests over outbound-only WhatsApp, grouped supplier messages, retryable failures, and guarded three-day follow-ups.
- Signed customer-specific order links that accept one submission and then show a restricted order summary.
- Google OAuth, strict Sheet header checks, encrypted token storage, persisted WhatsApp credentials, staging support, and a single-service Railway image.

For a quick reintroduction and a concise guide to every page, read [`HELP.md`](./HELP.md). Product rules live in [`PRODUCT_SPEC.md`](./PRODUCT_SPEC.md), API behavior in [`API_CONTRACT.md`](./API_CONTRACT.md), and exact workbook columns in [`SHEETS_CONTRACT.md`](./SHEETS_CONTRACT.md).

## Requirements

- Node.js 20 or newer (the production image uses Node 22)
- npm 10 or newer
- Two editable Google Sheets workbooks and a Google OAuth web client for real workflows
- A WhatsApp account only when supplier messaging is required

## Quick start

```bash
cp .env.example .env
npm install
npm run dev
```

Set at least the Operator and Owner credentials plus a 32-character `SESSION_SECRET` in the ignored `.env`. Open `http://localhost:5173`; the API runs at `http://localhost:4000` and exposes `GET /api/health` without authentication.

The UI shell can start before integrations are connected. To perform business writes, prepare the workbooks and connect Google from Settings by following [`ENVIRONMENT_SETUP.md`](./ENVIRONMENT_SETUP.md). Connect WhatsApp from the same page when ready to send supplier messages.

## Commands

```bash
npm run dev          # build shared code, then run API and web in watch mode
npm run typecheck    # strict TypeScript checks across workspaces
npm test             # Vitest suites across workspaces
npm run build        # shared, API, and production web builds
npm run format:check # Prettier verification
npm audit            # dependency audit
```

## Architecture

```text
apps/web        React 19 + Vite operator and public capability pages
apps/api        Express 5 API, services, Sheets repositories, and Baileys adapter
packages/shared Zod contracts, constants, types, calculations, and message templates
docs            fixture policy and UI-reference notes
```

In development, Vite proxies `/api` to Express. In production, Express serves the built SPA and API from one container. All durable business records live in Google Sheets; only encrypted Google OAuth data and WhatsApp linked-device credentials live on the local filesystem or Railway volume.

## Documentation map

| Document                                           | Use it for                                                    |
| -------------------------------------------------- | ------------------------------------------------------------- |
| [`HELP.md`](./HELP.md)                             | Fast ramp-up, setup checklist, and page-by-page operator help |
| [`AGENTS.md`](./AGENTS.md)                         | Product laws and development constraints                      |
| [`PRODUCT_SPEC.md`](./PRODUCT_SPEC.md)             | Current product scope and behavior                            |
| [`WORKFLOWS.md`](./WORKFLOWS.md)                   | End-to-end business transitions                               |
| [`DATA_MODEL.md`](./DATA_MODEL.md)                 | IDs, entities, statuses, and derived values                   |
| [`SHEETS_CONTRACT.md`](./SHEETS_CONTRACT.md)       | Exact tabs, headers, formulas, and write safety               |
| [`API_CONTRACT.md`](./API_CONTRACT.md)             | Routes and request semantics                                  |
| [`TEST_PLAN.md`](./TEST_PLAN.md)                   | Current automated coverage and manual smoke checks            |
| [`ENVIRONMENT_SETUP.md`](./ENVIRONMENT_SETUP.md)   | Local secrets, Google Cloud, Sheets, and WhatsApp setup       |
| [`RAILWAY_DEPLOYMENT.md`](./RAILWAY_DEPLOYMENT.md) | Production deployment and recovery                            |
| [`RAILWAY_STAGING.md`](./RAILWAY_STAGING.md)       | Isolated staging environment and promotion flow               |

Never commit `.env`, production business data, OAuth tokens, public capability URLs, encryption keys, or Baileys session files.

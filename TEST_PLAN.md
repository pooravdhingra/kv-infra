# Test plan

This plan reflects the `0.11.0` Vitest suites and the manual integration checks still required for Google Sheets and WhatsApp.

## Required repository checks

Run from the repository root before handoff:

```bash
npm run typecheck
npm test
npm run build
```

For documentation/formatting changes also run `npm run format:check`. `npm audit` is an additional dependency check, not part of the three mandatory project gates.

## Automated coverage present

### Shared rules and schemas

- Packed availability excludes unpacked stock and subtracts assigned stock.
- Reservation, compensating cancellation, and shipment transitions reject invalid quantities.
- Receiving/start/finish packing conserve quantities, enforce complete cartons, and return leftovers to unpacked.
- Stock suggestions distinguish reserve, active request, packing, supplier, receiving, and no-action outcomes.
- Quantity, weight, CBM, direct-quantity/carton derivation, decimal display, and missing packing metadata.
- New-SKU unit validation and OEM-specific ID behavior.

### API and persistence services

- Health payload and production SPA fallback behavior.
- Operator/Owner signed sessions, bad-cookie rejection, HTTPS cookie flags, failed-login throttling, and protected-route rejection.
- Google token encryption plus actionable unwritable-path errors.
- Exact Sheet header validation, timeout/quota retry policy, batch reads, in-flight deduplication, short read cache, write invalidation, and empty-tab result alignment.
- SKU migration/inference, create/provisional create, OEM sequences, expansion beyond four digits, archive, and active-list filtering.
- Inventory derivation, audited delta adjustment, and negative-state rejection.
- Order create, direct-quantity backfill, stock refresh, pending edits, append/cancel lines, reservation floor, yearly IDs, full-reservation semantics, and shipment guards.
- Receipt logging, unpacked inventory transition, and yearly IDs.
- Packing start/finish, reconciliation, linked assignment capped to need, excess availability, and append-only unlink snapshots.
- Allocation creation and compensating cancellation, including stale order-cell recovery.
- Supplier priority/cache behavior and deduplicated all-suppliers fallback.
- Individual and grouped supplier requests, approved wording, same-supplier combination, per-line request rows, randomized inter-supplier delay, and unlink behavior.
- WhatsApp number normalization, outbound-only inbound handling, success/failure audit logging, safe credential reset, disconnect, and invalid storage errors.
- Dashboard prioritization of failures, follow-ups, packing, incomplete SKUs, and order actions.
- Signed client links, single submission, restricted summary, shipment takedown, and private SKU-token validation.

### Web utilities

- Auth startup-race handling and app-session expiry detection.
- Decimal formatting without trailing zeroes.

## Important manual/integration coverage

The automated suites use repositories/fakes; they do not contact Google or WhatsApp and do not fully exercise React pages in a browser. Verify the following against isolated test workbooks and controlled phone numbers:

1. Copy `.env.example`, configure fake/test integrations, run `npm run dev`, and sign in as both roles.
2. Connect Google from Settings and confirm **Test Sheets connection** reports both workbook titles and all required master tabs.
3. Create/edit/archive a fake SKU and inspect Packing Master and Inventory identity synchronization.
4. Create a provisional SKU and direct-T-QTY order, then add carton metadata during packing and verify pending-order formulas are backfilled.
5. Create/edit an order; cancel a line with linked workflow records; verify no business row was deleted.
6. Receive general and exact-order stock; verify only the explicitly linked receipt can stop the intended request.
7. Start/finish packing with good, defective, short, and left-unpacked quantities; inspect Inventory and both QA events.
8. Reserve/cancel stock and verify positive plus compensating Allocation rows and synchronized order state.
9. Ship a fully reserved test order and verify completed browsing, Inventory consumption, and public-link takedown.
10. Link a non-production WhatsApp account, send only to a controlled number, retry a failure, and verify Supplier Requests plus WhatsApp Log.
11. Create a customer link, submit once in a private browser, confirm repeat submission is read-only, then disable another link.
12. Open the mobile SKU link and confirm a wrong token is rejected and a correct token creates through the same SKU rules.
13. Restart the API and confirm Google/WhatsApp credentials persist where expected. Remember that in-memory idempotency guards do not persist across restarts.

## Test data policy

Use only fake customers, suppliers, phone numbers, and SKUs. Never copy production workbooks, signed public URLs, OAuth data, or WhatsApp sessions into the repository or staging environment.

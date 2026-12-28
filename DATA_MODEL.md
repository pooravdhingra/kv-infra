# Data model

The live data model for version `0.11.0` is intentionally represented in readable Google Sheets. API schemas in `packages/shared/src/schemas` are the runtime contract.

## Identifiers

- SKU: `KV-BNNNN`, `KV-TNNNN`, `KV-PNNNN`, or `KV-XNNNN`, allocated independently by OEM. Four digits are the minimum; sequences expand without wrapping. Legacy identifiers remain valid and unchanged.
- Order: `ORD-YYYY-NNNN`
- Order line: `ORD-YYYY-NNNN-LNNN`
- Receipt: `REC-YYYY-NNNN`
- Packing session: `PACK-YYYY-NNNN`
- Allocation event: `ALLOC-YYYY-NNNN`
- Supplier request: `REQ-YYYY-NNNN`
- WhatsApp log event: `MSG-YYYY-NNNN`
- Client order link: `COL-YYYY-NNNN`

IDs, not row numbers, are cross-sheet references. A repeated SKU in one order is valid because each line has its own stable ID. Yearly sequences use four digits as a minimum and continue beyond them.

## Entities

- **SKU**: OEM, item identity, unit, carton quantity, weight, and dimensions.
- **Supplier**: a supplier option for an SKU, ordered by numeric priority; the deduplicated master can be used as a receiving fallback.
- **Order / order line**: requested demand, estimates, actual totals, stock state, and immutable line identity.
- **Inventory**: one aggregate active row per SKU across unpacked, in-packing, packed, assigned, and defective/short buckets.
- **Receipt**: append-only incoming-material event, optionally linked to one exact order line.
- **Packing event**: append-only start/finish/unlink snapshots under one packing ID.
- **Allocation event**: append-only positive reservation or negative compensating cancellation.
- **Supplier request**: shortfall request, delivery state, and follow-up schedule.
- **WhatsApp message**: append-only attempted-send audit, including failures.
- **Client order link**: customer-bound capability lifecycle; the signed token itself is never stored in Sheets.
- **Application session**: signed HttpOnly role cookie; no session row is stored in Sheets.

## Stored and derived statuses

- An order is derived as `PENDING` or `COMPLETED`; active row statuses include stock states, `CANCELLED`, and `SHIPPED`.
- Pending stock state is `READY_TO_RESERVE`, `NEEDS_PACKING`, `NEEDS_SUPPLIER`, or `FULLY_RESERVED` in API responses (written with spaces in visible order cells).
- Supplier request status is `SENT`, `SEND FAILED`, `CONFIRMED`, `RECEIVED`, or `UNLINKED`. `FOLLOW_UP_DUE` is calculated, never stored.
- QA status is `IN PACKING` or `FINISHED`. Both are append events under one packing ID; start rows are never rewritten.
- Client order link status is derived as `OPEN`, `SUBMITTED`, `DISABLED`, or `SHIPPED`.

## Derived values

- `PACKED TOTAL QTY = PACKED CTNS × QTY / CARTON`
- `AVAILABLE QTY = PACKED TOTAL QTY - TOTAL ASSIGNED`
- `T-QTY = NO OF CTNS × QUANTITY/CTN`
- `GROSS WT = NO OF CTNS × WEIGHT/CTN`
- `VOLUME (CBM) = LENGTH (in) × BREADTH (in) × HEIGHT (in) × NO OF CTNS × 0.000016387064`
- Order `RESERVED QTY` is derived from positive and compensating allocation events; the sheet cell is a synchronized view.
- `SHORTFALL QTY` and suggested action use current remaining demand, packed availability, unpacked stock, and active request state.

Derived quantities are recalculated from source fields and may never drift below zero. Unpacked and in-packing quantities never count as available.

While an SKU has no positive `QUANTITY/CTN`, an order line stores direct `T-QTY` and has no carton count, gross-weight estimate, or volume estimate. Once packing metadata is recorded, matching pending lines are backfilled and return to the standard formulas; completed orders are never rewritten.

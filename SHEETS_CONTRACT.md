# Google Sheets contract

This is the active `0.11.0` workbook contract. Column names and order below are exact. Integration code must fail visibly when headers do not match; it must not silently write into a guessed column.

## PACKING MASTER LIST

`SKU`, `ITEM DESCRIPTION`, `QUANTITY/CTN`, `UNIT`, `WEIGHT/CTN`, `LENGTH`, `BREADTH`, `HEIGHT`, `OEM`, `MODEL`

One row per SKU. Creating a SKU also creates its zero-valued inventory row if absent.

New SKU identifiers encode the OEM and maintain independent sequences: `KV-B0001` for Bajaj, `KV-T0001` for TVS, `KV-P0001` for Piaggio, and `KV-X0001` for Other. Four digits are the minimum; sequences expand naturally to five or more digits. Existing `KV-000001`-style and other legacy identifiers remain valid and unchanged. `OEM` stores `Bajaj`, `TVS`, `Piaggio`, or `Other`. When upgrading the previous eight-column sheet, the application adds `OEM` as column I and infers existing rows from their encoded identifier; legacy identifiers default to `Other`. New SKU units are `pcs`, `set`, or `kit`, and item descriptions are stored in uppercase. `WEIGHT/CTN` is stored in kilograms; `LENGTH`, `BREADTH`, and `HEIGHT` are stored in inches. A provisional SKU may be created with OEM, model, and item description; `QUANTITY/CTN`, `WEIGHT/CTN`, `LENGTH`, `BREADTH`, and `HEIGHT` are stored as `0` until measured and edited, and `UNIT` defaults to `pcs`.

## MODEL MASTER

`OEM`, `MODEL`

One row per OEM and model. Model names are trimmed and unique per OEM ignoring case. The app creates this tab on first access. Packing Master column J stores the canonical model name. The app adds the header to the exact prior Packing Master layout and leaves existing model cells blank. New SKU writes require a model registered for the SKU's OEM.

## CLIENT ORDER LINKS

`LINK ID`, `CUSTOMER NAME`, `CREATED AT`, `ORDER ID`, `SUBMITTED AT`, `DISABLED AT`

One row per customer-specific capability link. The sheet contains human-readable link identity and lifecycle fields but never stores the signed URL token. `ORDER ID` and `SUBMITTED AT` are filled exactly once when the client submits. `DISABLED AT` takes the link down without deleting its audit row. A submitted link also becomes unavailable automatically when its linked order is shipped. The application creates this tab and its header automatically when the first link is generated or the Sheets connection is tested.

## SUPPLIER MASTER LIST

`SKU`, `ITEM DESCRIPTION`, `NAME`, `NUMBER`, `PRIORITY SCALE`

Multiple rows per SKU are allowed. Lower priority-scale value is offered first. Supplier Master writes require an active Packing Master SKU and derive its item description from that row. New numbers are stored as normalized international digits and are unique per SKU. Edit resolves the original SKU and phone against the current sheet. No row number is exposed as a durable identifier. Writes invalidate the Sheets cache so subsequent workflow reads see the change.

## Order tabs

Tab name: `Customer Name - DD Mon YYYY`. Resolve collisions safely without changing the order ID.

Visible columns: `SKU`, `ITEM DESCRIPTION`, `QUANTITY/CTN`, `UNIT`, `NO OF CTNS`, `T-QTY`, `WEIGHT/CTN`, `GROSS WT`, `VOLUME`, `STATUS`, `LENGTH`, `BREADTH`, `HEIGHT`.

Hidden columns: `ORDER ID`, `ORDER LINE ID`, `ORDER DATE`, `REQUIRED QTY`, `RESERVED QTY`, `SHORTFALL QTY`, `SUPPLIER REQUEST STATUS`, `LAST UPDATED`, `ORDER NOTES`, `CUSTOMER NAME`, `ACTUAL GROSS WT`, `ACTUAL VOLUME`.

Customer names are stored in uppercase.

The first row is frozen and all system columns are hidden. Normally, `T-QTY`, `GROSS WT`, `VOLUME`, and `REQUIRED QTY` are formulas. A provisional line whose SKU has `QUANTITY/CTN = 0` stores operator-entered `T-QTY` directly, leaves `NO OF CTNS`, `GROSS WT`, and `VOLUME` blank, and keeps `REQUIRED QTY = T-QTY`. Estimated order totals sum only the numeric line values, so incomplete SKUs contribute zero rather than making the complete order estimate missing. When packing later records a positive carton quantity, every matching pending line receives the latest SKU packing values, derives `NO OF CTNS = T-QTY / QUANTITY/CTN`, and returns to normal formulas; completed orders are never rewritten. Volume converts inch dimensions to CBM using `LENGTH × BREADTH × HEIGHT × NO OF CTNS × 0.000016387064`. A stock-check refresh also rewrites this formula for complete pending order rows. `ACTUAL GROSS WT` and `ACTUAL VOLUME` are order-level values stored only in `X2:Y2`; cells below are unused. The application automatically adds these two headers to legacy 23-column order tabs. While pending, `STATUS` is one of `READY TO RESERVE`, `NEEDS PACKING`, `NEEDS SUPPLIER`, or `FULLY RESERVED`. A fully reserved row has zero `SHORTFALL QTY`. The append-only allocation ledger is authoritative for `RESERVED QTY`; a stock-check refresh reconciles that value and updates `STATUS`, `SHORTFALL QTY`, and `LAST UPDATED` without assigning additional stock. Operator edits preserve every existing row and `ORDER LINE ID`; they may update metadata and quantities, append new lines, or remove a line by changing its status to `CANCELLED`. A cancelled row is excluded from active order totals and workflows but is never deleted. The original tab title remains its audit identity even if customer name or date is corrected. Shipping writes `SHIPPED` only to active order lines and the same completion timestamp to `LAST UPDATED`, while Inventory reduces `PACKED CTNS` and `TOTAL ASSIGNED` by the shipped quantities. No business rows are deleted or moved between spreadsheets.

## INVENTORY

`SKU`, `ITEM DESCRIPTION`, `QTY / CARTON`, `UNIT`, `UNPACKED QTY`, `IN PACKING QTY`, `PACKED CTNS`, `PACKED TOTAL QTY`, `TOTAL ASSIGNED`, `AVAILABLE QTY`, `DEFECTIVE / SHORT QTY`, `LAST RECEIVED DATE`, `LAST PACKED DATE`, `WAREHOUSE LOCATION`, `NOTES`, `LAST UPDATED`

Exactly one active row per SKU. Unpacked and in-packing stock never contribute to available quantity.

`PACKED TOTAL QTY = PACKED CTNS × QTY / CARTON`. `AVAILABLE QTY = PACKED TOTAL QTY − TOTAL ASSIGNED`. Both are written as visible formulas, while the API independently recalculates and validates them before returning data. A provisional SKU may have `QTY / CARTON = 0`; it can be ordered by direct `T-QTY`, but it cannot produce complete packed cartons until a positive carton quantity is recorded. Manual corrections use deltas, cannot make any stock bucket negative, and append the operator-entered reason to `NOTES` rather than deleting history.

## PACKAGING INVENTORY

`MATERIAL ID`, `TYPE`, `LENGTH`, `BREADTH`, `HEIGHT`, `STOCK`

Separate from SKU inventory in the master workbook. One row per unique type and dimensions with a stable UUID. `TYPE` is `Carton`, `Box`, or `Poly`. Dimensions are positive inches. Poly leaves height blank. Stock starts at zero and counts whole pieces. The app creates this tab and Packaging Movements on first access.

## PACKAGING MOVEMENTS

Packaging Materials shows up to the ten most recently appended movements for the selected material, newest first. The UI labels the stored reason as Remarks.

`OPERATION ID`, `TIMESTAMP`, `MATERIAL ID`, `DELTA`, `REASON`, `PACKING ID`

Append-only. Manual adjustments are signed whole pieces with a reason and a retry-safe operation ID. Packing usage records negative deltas with the packing ID. All usage and stock changes are written in the same master-workbook batch as QA completion. Blank usage writes nothing to these tabs. Rejected deductions do not change packaging stock. Use the app for edits to keep balances and movements in sync.

## RECEIVING LOG

`RECEIPT ID`, `DATE`, `SKU`, `ITEM DESCRIPTION`, `QTY RECEIVED`, `UNIT`, `SUPPLIER`, `WAREHOUSE LOCATION`, `RECEIVED BY`, `NOTES`, `ITEM CHECK STATUS`, `ORDER ID`, `ORDER LINE ID`

Append-only. `ITEM CHECK STATUS` starts as `UNCHECKED`. Order identifiers are blank for general stock. Only an explicit exact order-line link changes its order/request state.

`RECEIVED BY` is stored in uppercase.

## QA LOG

`PACKING ID`, `DATE`, `SKU`, `ITEM DESCRIPTION`, `QTY TAKEN FOR PACKING`, `GOOD QTY`, `PACKED CTNS`, `DEFECTIVE QTY`, `SHORT QTY`, `ASSIGNED TO ORDER?`, `ORDER ID`, `ORDER LINE ID`, `STATUS`, `NOTES`, `LEFT UNPACKED`

Append-only. Starting packing appends an `IN PACKING` event. Finishing appends a second `FINISHED` event with the same packing ID; the initial row is never edited. Removing a linked order line appends another snapshot with blank order identifiers and an `[UNLINKED FROM …]` note, leaving all earlier events intact. `GOOD QTY + DEFECTIVE QTY + SHORT QTY + LEFT UNPACKED` must equal quantity taken, and good quantity must equal complete packed cartons multiplied by the SKU carton quantity. Left-unpacked quantity returns to Inventory's unpacked bucket.

## ORDER ALLOCATIONS

`ALLOCATION ID`, `ORDER ID`, `ORDER LINE ID`, `SKU`, `ITEM DESCRIPTION`, `QTY ASSIGNED`, `NOTES`

Append-only. This is the source for preventing double assignment.

Finishing packing creates an allocation automatically only when the operator explicitly linked the packing session to an exact order line. Its notes include the source packing ID, and assignment is capped at the line's remaining demand.

Direct reservations append a positive `QTY ASSIGNED`. Cancellation never removes that row: it appends a new allocation event with the negative quantity and a notes prefix of `[CANCELS: original-allocation-id]`.

## SUPPLIER REQUESTS

`REQUEST ID`, `ORDER ID`, `ORDER LINE ID`, `SKU`, `ITEM DESCRIPTION`, `REQUIRED QTY`, `AVAILABLE QTY`, `SHORTFALL QTY`, `SELECTED SUPPLIER`, `SUPPLIER NUMBER`, `SUPPLIER PRIORITY`, `LAST MESSAGE AT`, `NEXT FOLLOW-UP AT`, `STATUS`, `FOLLOW-UP ENABLED`, `NOTES`, `MESSAGE GROUP ID`, `MESSAGE BODY`, `FOLLOW-UP COUNT`, `DELIVERY CONFIRMATION PENDING`

One row per order line. Status is `DRAFT`, `SENT`, `CONFIRMED`, `RECEIVED`, or `UNLINKED`. `MESSAGE GROUP ID` records the original batch grouping. The live send queue combines unsent drafts from pending orders by normalized `SUPPLIER NUMBER`. Only an operator's **Mark sent** action records a send. Enabled reminders are due three days after the last recorded send. Receiving or unlinking clears reminders. An optional delivery confirmation is queued for manual sending. The app no longer uses a WhatsApp Log tab.

## Write safety

- Validate headers before every mutation.
- Read by immutable ID; do not persist row numbers as identity.
- Record timestamps in ISO 8601 and display them in the operator's local timezone.
- A retry with the same idempotency key must not duplicate an append during one running API process. The current in-memory guards are not durable across restarts.
- Google Sheets timeouts and transient throttling responses use bounded exponential-backoff retries before an operator-facing error is returned.
- Concurrent reads for tabs in the same workbook are batched, duplicate in-flight reads are shared, and a short read-through cache is invalidated immediately after application writes.
- Never physically delete a business row from the application.
- SKU deletion archives the matching Packing Master and Inventory identities with a `DELETED-` prefix in one batch update. Active views hide archived SKUs, while generated sequence numbers continue to account for them.

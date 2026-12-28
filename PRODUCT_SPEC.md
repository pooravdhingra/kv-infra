# Product specification

This document describes the implemented `0.11.0` product. `HELP.md` is the shorter operator-facing guide.

## Product principle

The dashboard is the safe action layer, Google Sheets are the human-readable verification layer, and WhatsApp is the supplier communication layer. The home screen answers “What should I do next?” without turning the system into an analytics product.

## Users and access

- **Operator** and **Owner** sign in with environment-configured passwords and receive 12-hour signed cookie sessions by default. They currently share the same workspace permissions; the role is retained for future authorization.
- **Customers** do not receive accounts. A signed customer-specific link permits one order submission and then shows only that order’s restricted summary.
- **Private mobile SKU users** can create an SKU through the permanent tokenized URL from Settings. The link is a secret capability, not a user account.

## Implemented capabilities

1. Create, search, edit, and audit-archive an SKU with an OEM-specific generated identifier.
2. Create or correct an order and maintain its human-readable order tab without deleting historical rows.
3. Calculate estimated gross weight and CBM from complete SKU measurements and record actual order totals later.
4. Accept demand for provisional SKUs as direct total quantity until carton metadata is known.
5. Show packed, assigned, available, unpacked, in-packing, defective/short, and location values per SKU.
6. Receive general or exact-order material into unpacked stock.
7. Start packing, reconcile QA, update missing SKU measurements, return leftovers, and optionally auto-assign linked good stock.
8. Reserve packed stock, append compensating cancellation events, and ship only a fully reserved order.
9. Request shortfall stock from prioritized suppliers individually or as approved grouped WhatsApp messages.
10. Track failed sends, supplier confirmation, receipt, disabled follow-ups, and guarded three-day follow-ups.
11. Create, copy, monitor, and disable single-submit customer order links.
12. Connect/test/disconnect Google, connect/disconnect WhatsApp, and copy the private mobile SKU link.

## Application pages

The authenticated navigation contains Home, SKU, Orders, Receive, Packing, Inventory, Suppliers, and Settings. Orders also contains New/Edit Order, Order Detail, and Client Order Links. Packing contains Start and Finish Packing. Supplier workflows include individual and grouped request screens. Public routes host the customer order form/summary and private SKU form.

See `HELP.md` for exact routes and the action available on each page.

## Suggested action order

1. If packed available quantity covers the remaining requirement, suggest reservation.
2. If an active supplier request already covers a shortfall, show its supplier/request state rather than opening a duplicate request.
3. Otherwise, if unpacked quantity can cover the gap, suggest packing/QA.
4. If stock cannot cover the gap, suggest a supplier request.
5. Receiving remains an explicit alternative while demand remains.
6. Once every active line is fully reserved, permit shipment completion.

The dashboard ranks failed sends and due follow-ups before active packing, incomplete SKU metadata, ready-to-ship orders, supplier shortfalls, packing needs, and stock ready to reserve.

## Measurement and identity rules

- Carton dimensions are inches; volume is cubic metres: `LENGTH × BREADTH × HEIGHT × NO OF CTNS × 0.000016387064`.
- Carton weight is kilograms.
- New units are `pcs`, `set`, and `kit`; legacy stored units remain readable.
- New identifiers use independent OEM sequences: `B` for Bajaj, `T` for TVS, `P` for Piaggio, and `X` for Other. Existing identifiers remain unchanged and are never reused.

## Out of scope

A general client portal or client login, predictive ordering, shipping documents, sticker printing, nested packing hierarchy, management analytics, inbound WhatsApp ingestion, and container optimization remain out of scope.

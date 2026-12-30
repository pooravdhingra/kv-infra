# KV Infra Operations OS — quick help

This is the concise setup and operator guide for version `0.11.0`.

## What the app does

The app is a guarded workflow layer over two Google Sheets workbooks. It manages SKUs, orders, inventory, receiving, packing/QA, stock reservation, supplier WhatsApp requests, follow-ups, and shipment completion. Sheets remain readable and authoritative for audit; operators send supplier drafts in WhatsApp Web.

The normal stock path is:

```text
Receive → Unpacked → Start packing → In packing → Finish QA → Packed
  → Reserve to order → Ship
```

Available stock is packed total minus assigned stock. Unpacked and in-packing stock are never available.

## Local setup

1. Install Node.js 20+ and npm 10+.
2. From the repository root, run:

   ```bash
   cp .env.example .env
   npm install
   ```

3. Set Operator/Owner passwords and generate three different secrets with `openssl rand -hex 32` for `SESSION_SECRET`, `TOKEN_ENCRYPTION_KEY`, and `PUBLIC_SKU_FORM_TOKEN`.
4. Create the master and orders workbooks with the exact tabs/headers in `ENVIRONMENT_SETUP.md`, enable the Google Sheets API, and fill the Google/Sheet variables in `.env`.
5. Run `npm run dev`, open `http://localhost:5173`, and sign in.
6. Open **Settings**: connect Google, run **Test Sheets connection**.
7. Before real use, run `npm run typecheck`, `npm test`, and `npm run build`.

The UI can load without Google, but business data and mutations require a valid Sheets connection. WhatsApp is required only for sending supplier messages. Full setup details are in `ENVIRONMENT_SETUP.md`; Railway instructions are in `RAILWAY_DEPLOYMENT.md` and `RAILWAY_STAGING.md`.

## Page guide

| Page / route                                            | What it shows                                                                                        | Main actions                                                                                                                                                          |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Sign in**                                             | Operator or Owner role selection                                                                     | Enter the configured password; five bad attempts temporarily lock the client                                                                                          |
| **Home** `/`                                            | Pending orders, supplier shortfalls, packing, send failures, prioritized next steps, recent activity | Jump directly to the recommended workflow or a quick action                                                                                                           |
| **SKU** `/skus`                                         | Searchable active SKU master and missing packing values                                              | Create, edit, or archive an SKU. Use Manage models to add choices for each OEM                                                                                        |
| **Orders** `/orders`                                    | Separate Pending and Completed order lists                                                           | Create an order, open one, or manage client order links                                                                                                               |
| **New/Edit order** `/orders/new`, `/orders/:id/edit`    | Customer/date/notes, line editor, estimated totals; actual weight/CBM while editing                  | Search or quick-create SKUs, enter cartons or direct T-QTY, append/remove lines, save corrections                                                                     |
| **Order detail** `/orders/:id`                          | Estimates, actual totals, live stock check, suggestions, allocation history, Sheet link              | Refresh stock, reserve, cancel a reservation with a reason, open receiving/packing/supplier flows, request all shortfalls, or ship when fully reserved                |
| **Client order links** `/orders/client-links`           | Customer-specific open/submitted/disabled/shipped links                                              | Create and copy a link, open its order after submission, or disable it                                                                                                |
| **Receive** `/receiving`                                | Receipt form plus 20 recent receipts                                                                 | Search or quick-create an SKU, choose a known supplier, receive general stock or link an exact order line, optionally mark its request received and send confirmation |
| **Packing** `/packing`                                  | Active sessions and SKUs with unpacked stock                                                         | Start a session or finish an active one                                                                                                                               |
| **Start packing** `/packing/start`                      | SKU, available unpacked quantity, optional open order line                                           | Move a positive quantity from unpacked to in-packing                                                                                                                  |
| **Finish packing** `/packing/:id/finish`                | QA reconciliation and optional missing SKU measurement editor                                        | Enter full cartons, defects, shortage, and leftovers; finish only when every taken unit is accounted for                                                              |
| **Inventory** `/inventory`                              | Searchable stock buckets and locations for every active SKU                                          | Open an SKU’s inventory detail                                                                                                                                        |
| **Inventory detail** `/inventory/:sku`                  | Packed/available/unpacked/in-packing/defective totals                                                | Apply signed audited deltas or change location; a reason is required                                                                                                  |
| **Suppliers** `/supplier-requests`                      | All requests and send/follow-up state                                                                | Review drafts and due reminders, open WhatsApp Web, mark sent, confirm or receive                                                                                     |
| **Supplier Master** `/supplier-requests/master`         | Supplier assignments for active SKUs                                                                 | Search, add, or edit supplier name, phone, and priority. Lower priority numbers appear first                                                                          |
| **Review supplier requests** `/supplier-requests/group` | All eligible shortfalls for one order                                                                | Choose suppliers/quantities, edit each draft, approve every draft, then save grouped drafts by supplier number                                                        |
| **Settings** `/settings`                                | Google and private mobile SKU-link status                                                            | Connect/test/reconnect/disconnect Google; copy the mobile SKU link                                                                                                    |
| **Customer order** `/order/:token`                      | Public SKU catalogue and order form, then a restricted summary                                       | Submit once; no inventory, supplier, allocation, or Sheet internals are exposed                                                                                       |
| **Mobile SKU form** `/add-sku/:token`                   | Private minimal SKU form                                                                             | Create a provisional or measured SKU with an OEM and model                                                                                                            |

Unknown authenticated routes show a simple not-found page.

## Everyday operating sequence

1. Start at **Home** and work the top recommended actions.
2. Create or accept an order, then open its detail page and refresh stock.
3. Reserve packed stock where available.
4. For unpacked stock, start and finish packing; linked good stock auto-assigns only up to the line’s remaining need.
5. For shortages, use **Request all shortfalls** on the order. Suppliers shows one unsent message per phone number across pending orders.
6. Receive deliveries. Link the exact order line only when the receipt belongs to it, and explicitly choose whether to stop its supplier follow-up.
7. Complete packing/QA, reserve any balance, and ship only after every active line is fully reserved.

## Safety notes

- Never manually reorder or rename contract columns. The API rejects mismatched headers.
- Do not delete business rows in Sheets. Use the app’s archive, cancel, disable, receive, and ship actions.
- A manual Inventory edit is a signed delta, not a replacement total.
- **Packaging Materials** lets you add carton, box, and poly sizes and increase or decrease stock with a reason. Dimensions are in inches. Poly uses only length and breadth.
- Use **View history** on a packaging size to see up to ten stock changes and their remarks.
- On **Finish packing**, open **Record packaging usage**, select a size from the dropdown, and enter the pieces used. Add another row if needed, or leave usage blank to finish without deducting stock.
- Treat customer order URLs and the mobile SKU URL as secrets.
- Disconnecting WhatsApp removes its saved linked-device session and requires a new QR scan.

# API modules

The Express API is assembled in `apps/api/src/app.ts`. Every business route after `/api/public` is protected by the signed application-session middleware.

| Module              | Responsibility                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `auth`              | Operator/Owner login, signed cookies, logout, and login throttling                        |
| `dashboard`         | Prioritized actions, operational counts, pending orders, and recent activity              |
| `google`            | OAuth URL/callback, encrypted token persistence, status, disconnect, and workbook checks  |
| `sheets`            | Header-safe Google Sheets reads/writes, batching, caching, timeout, and retry policy      |
| `sku`               | OEM-specific IDs, master/inventory identity sync, edit, and archive                       |
| `inventory`         | Derived totals and audited manual deltas                                                  |
| `orders`            | Order tabs, stock checks, edits, line cancellation, and shipment completion               |
| `receiving`         | Receipt log, unpacked inventory, and optional exact order/request linking                 |
| `packing`           | Start/finish QA events, inventory transitions, metadata completion, and linked assignment |
| `allocations`       | Append-only reserve and compensating cancellation ledger                                  |
| `suppliers`         | Prioritized SKU suppliers and deduplicated master fallback                                |
| `supplier-requests` | Individual/bulk requests, state changes, retries, and three-day follow-ups                |
| `whatsapp`          | Outbound-only Baileys connection and append-only send audit                               |
| `public-links`      | Signed single-submit client orders and permanent token-protected SKU form                 |

The normal feature shape is route → service → repository/adapter, with request/response contracts in `packages/shared`. Keep workflow decisions in services or shared pure functions and keep route handlers limited to authentication, parsing, status codes, and response envelopes.

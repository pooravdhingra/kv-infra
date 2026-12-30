import {
  orderLabel,
  skuItemLabel,
  initialOrderMessage,
} from "@kv-infra/shared";
import { useEffect, useState } from "react";
import {
  combineInitialOrderMessages,
  followUpMessage,
  whatsappWebDraftUrl,
  type SupplierRequest,
  type RecordSupplierMessage,
} from "@kv-infra/shared";

import {
  apiErrorMessage,
  disableSupplierFollowUps,
  listSupplierRequests,
  markSupplierRequestConfirmed,
  markSupplierRequestReceived,
  recordSupplierMessage,
} from "../api/client";

const displayDate = (value: string | null) =>
  value ? new Date(value).toLocaleString() : "—";

export const SupplierRequestsPage = () => {
  const [requests, setRequests] = useState<SupplierRequest[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");

  const refresh = async () => setRequests(await listSupplierRequests());

  useEffect(() => {
    const load = () =>
      void refresh()
        .catch((error) => setMessage(apiErrorMessage(error)))
        .finally(() => setLoading(false));
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) load();
    };
    load();
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);

  const run = async (
    key: string,
    action: () => Promise<unknown>,
    success: string,
  ) => {
    setBusy(key);
    setMessage("");
    try {
      await action();
      await refresh();
      setMessage(success);
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setBusy("");
    }
  };

  const pending = requests.filter((request) => request.status !== "RECEIVED");

  const drafts = new Map<string, SupplierRequest[]>();
  for (const request of requests) {
    if (request.status !== "DRAFT" || !request.orderPending) continue;
    const key = request.supplierNumber;
    const group = drafts.get(key) ?? [];
    group.push(request);
    drafts.set(key, group);
  }
  const item = (request: SupplierRequest) => ({
    itemDescription: request.itemDescription,
    model: request.model,
    sku: request.sku,
    quantity: request.shortfallQuantity,
    unit: request.unit,
  });
  const queue = [
    ...Array.from(drafts.values(), (group) => ({
      request: group[0]!,
      label: "Initial request",
      lineCount: group.length,
      orders: [
        ...new Map(group.map((request) => [request.orderId, request])).values(),
      ],
      body: combineInitialOrderMessages(
        group.map((request) => ({
          messageBody:
            request.model &&
            request.messageBody ===
              initialOrderMessage([
                {
                  itemDescription: request.itemDescription,
                  quantity: request.shortfallQuantity,
                  unit: request.unit,
                },
              ])
              ? initialOrderMessage([item(request)])
              : request.messageBody,
          item: item(request),
        })),
      ),
      input: {
        kind: "initial",
        expectedRequestIds: group.map((request) => request.requestId),
      } satisfies RecordSupplierMessage,
    })),
    ...requests
      .filter((request) => request.followUpDue && request.nextFollowUpAt)
      .map((request) => ({
        request,
        label: "Follow-up due",
        lineCount: 1,
        orders: [request],
        body: followUpMessage([item(request)]),
        input: {
          kind: "follow-up",
          expectedFollowUpAt: request.nextFollowUpAt!,
        } satisfies RecordSupplierMessage,
      })),
    ...requests
      .filter((request) => request.deliveryConfirmationPending)
      .map((request) => ({
        request,
        label: "Delivery confirmation",
        lineCount: 1,
        orders: [request],
        body: `Hello Bhaiya, material receive ho gaya: ${skuItemLabel(request)}. Thank you.`,
        input: { kind: "delivery" } satisfies RecordSupplierMessage,
      })),
  ];

  return (
    <section className="page-panel">
      <div className="page-title-row orders-title-row">
        <div>
          <h1>Supplier requests</h1>
        </div>
        <a className="secondary-button" href="/supplier-requests/master">
          Supplier Master
        </a>
      </div>
      {message && <div className="notice">{message}</div>}
      <section
        className="supplier-queue"
        aria-labelledby="supplier-queue-heading"
      >
        <h2 id="supplier-queue-heading">
          Messages to send <span>{queue.length}</span>
        </h2>
        <p>
          Send each message in WhatsApp Web, then return here to mark it sent.
        </p>
        {loading ? (
          <p>Loading messages…</p>
        ) : (
          queue.length === 0 && (
            <p className="supplier-queue-empty">No messages waiting.</p>
          )
        )}
        <div className="supplier-draft-grid">
          {queue.map(({ request, label, body, input, lineCount, orders }) => {
            const key = JSON.stringify([request.requestId, input, body]);
            return (
              <MessageDraft
                key={key}
                label={label}
                lineCount={lineCount}
                orders={orders}
                request={request}
                body={body}
                busy={Boolean(busy)}
                onRecord={() =>
                  void run(
                    key,
                    () => recordSupplierMessage(request.requestId, input),
                    "Send recorded.",
                  )
                }
              />
            );
          })}
        </div>
      </section>
      <h2 className="supplier-register-title">Request register</h2>
      <div className="metric-grid request-metrics">
        <div className="metric-primary">
          <span>Pending</span>
          <strong>{pending.length}</strong>
        </div>
        <div>
          <span>Confirmed</span>
          <strong>
            {
              requests.filter((request) => request.status === "CONFIRMED")
                .length
            }
          </strong>
        </div>
        <div>
          <span>Unsent request lines</span>
          <strong>
            {requests.filter((request) => request.status === "DRAFT").length}
          </strong>
        </div>
      </div>
      <div className="data-table" role="table" aria-label="Supplier requests">
        <div
          className="supplier-request-row supplier-request-head mobile-record-head"
          role="row"
        >
          <span role="columnheader">Request / order</span>
          <span role="columnheader">SKU / item</span>
          <span role="columnheader">Supplier</span>
          <span role="columnheader">Pending qty</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Next follow-up</span>
          <span role="columnheader">Actions</span>
        </div>
        {requests.map((request) => (
          <div
            className="supplier-request-row mobile-record"
            role="row"
            key={request.requestId}
          >
            <span role="cell" data-field="Request / order" data-wide="true">
              <strong>{request.requestId}</strong>
              <a href={`/orders/${request.orderId}`}>{orderLabel(request)}</a>
            </span>
            <span role="cell" data-field="SKU / item" data-wide="true">
              <strong>{request.sku}</strong>
              <small>
                {[request.itemDescription, request.model]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <span role="cell" data-field="Supplier">
              <strong>{request.selectedSupplier}</strong>
              <small>Priority {request.supplierPriority}</small>
            </span>
            <span role="cell" data-field="Pending qty">
              {request.shortfallQuantity} {request.unit}
            </span>
            <span
              role="cell"
              data-field="Status"
              className={`request-status ${request.status.toLowerCase().replace(" ", "-")}`}
            >
              {request.status}
            </span>
            <span role="cell" data-field="Next follow-up">
              {displayDate(request.nextFollowUpAt)}
              <small>{request.followUpNumber} follow-ups sent</small>
            </span>
            <span
              role="cell"
              data-field="Actions"
              data-wide="true"
              className="request-actions"
            >
              {request.status === "SENT" && (
                <button
                  className="text-button"
                  aria-busy={busy === `${request.requestId}-confirm`}
                  disabled={Boolean(busy)}
                  onClick={() =>
                    void run(
                      `${request.requestId}-confirm`,
                      () => markSupplierRequestConfirmed(request.requestId),
                      `${request.requestId} marked confirmed.`,
                    )
                  }
                >
                  Confirm
                </button>
              )}
              {request.status !== "RECEIVED" && (
                <button
                  className="text-button"
                  aria-busy={busy === `${request.requestId}-received`}
                  disabled={Boolean(busy)}
                  onClick={() =>
                    void run(
                      `${request.requestId}-received`,
                      () => markSupplierRequestReceived(request.requestId),
                      `${request.requestId} marked received.`,
                    )
                  }
                >
                  Received
                </button>
              )}
              {request.followUpEnabled && request.status !== "RECEIVED" && (
                <button
                  className="text-button danger-text"
                  aria-busy={busy === `${request.requestId}-stop`}
                  disabled={Boolean(busy)}
                  onClick={() =>
                    void run(
                      `${request.requestId}-stop`,
                      () =>
                        disableSupplierFollowUps(
                          request.requestId,
                          "Disabled by operator",
                        ),
                      `Follow-ups disabled for ${request.requestId}.`,
                    )
                  }
                >
                  Stop follow-ups
                </button>
              )}
            </span>
          </div>
        ))}
        {requests.length === 0 && (
          <div className="table-empty">No supplier requests recorded yet.</div>
        )}
      </div>
    </section>
  );
};

const MessageDraft = ({
  label,
  lineCount,
  orders,
  request,
  body,
  busy,
  onRecord,
}: {
  label: string;
  lineCount: number;
  orders: Pick<SupplierRequest, "orderId" | "customerName">[];
  request: SupplierRequest;
  body: string;
  busy: boolean;
  onRecord: () => void;
}) => {
  const [draft, setDraft] = useState(body);
  const [opened, setOpened] = useState(false);
  return (
    <article className="supplier-draft-card">
      <header>
        <span className="supplier-draft-kind">{label}</span>
        <h3>{request.selectedSupplier}</h3>
        <p>
          +{request.supplierNumber} · {lineCount}{" "}
          {lineCount === 1 ? "item" : "items"}
        </p>
        <ul className="supplier-draft-orders" aria-label="Included orders">
          {orders.map((order) => (
            <li key={order.orderId}>
              <a href={`/orders/${encodeURIComponent(order.orderId)}`}>
                {orderLabel(order)}
              </a>
            </li>
          ))}
        </ul>
      </header>
      <label className="supplier-draft-label">
        Message
        <div className="supplier-draft-editor" data-replica={draft + " "}>
          <textarea
            rows={1}
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setOpened(false);
            }}
          />
        </div>
      </label>
      <div className="supplier-draft-actions">
        {draft.trim() && (
          <a
            className="primary-button"
            href={whatsappWebDraftUrl(request.supplierNumber, draft)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpened(true)}
          >
            Open in WhatsApp Web
          </a>
        )}
        <button
          type="button"
          className="secondary-button"
          disabled={busy || !opened}
          onClick={onRecord}
        >
          Mark sent
        </button>
      </div>
    </article>
  );
};

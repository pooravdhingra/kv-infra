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
  const created = new URLSearchParams(window.location.search).get("created");
  const [requests, setRequests] = useState<SupplierRequest[]>([]);
  const [message, setMessage] = useState(
    created === "group"
      ? "Approved supplier requests processed."
      : created
        ? "Supplier request recorded."
        : "",
  );
  const [busy, setBusy] = useState("");

  const refresh = async () => setRequests(await listSupplierRequests());

  useEffect(() => {
    void refresh().catch((error) => setMessage(apiErrorMessage(error)));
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
    const group = drafts.get(request.messageGroupId) ?? [];
    group.push(request);
    drafts.set(request.messageGroupId, group);
  }
  const item = (request: SupplierRequest) => ({
    itemDescription: request.itemDescription,
    quantity: request.shortfallQuantity,
    unit: request.unit,
  });
  const queue = [
    ...Array.from(drafts.values(), (group) => ({
      request: group[0]!,
      label: "Initial request",
      body: combineInitialOrderMessages(
        group.map((request) => ({
          messageBody: request.messageBody,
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
        body: "Hello Bhaiya, material receive ho gaya. Thank you.",
        input: { kind: "delivery" } satisfies RecordSupplierMessage,
      })),
  ];

  return (
    <section className="page-panel">
      <div className="page-title-row orders-title-row">
        <div>
          <h1>Supplier requests</h1>
        </div>
      </div>
      {message && <div className="notice">{message}</div>}
      <h2>Messages to send</h2>
      <p>
        Send each message in WhatsApp Web, then return here to mark it sent.
      </p>
      {queue.length === 0 && <p>No messages waiting.</p>}
      {queue.map(({ request, label, body, input }) => {
        const key = `${request.requestId}-${input.kind}-${request.nextFollowUpAt ?? ""}-${body}`;
        return (
          <MessageDraft
            key={key}
            label={label}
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
        <div className="supplier-request-row supplier-request-head" role="row">
          <span>Request / order</span>
          <span>SKU / item</span>
          <span>Supplier</span>
          <span>Pending qty</span>
          <span>Status</span>
          <span>Next follow-up</span>
          <span>Actions</span>
        </div>
        {requests.map((request) => (
          <div
            className="supplier-request-row"
            role="row"
            key={request.requestId}
          >
            <span>
              <strong>{request.requestId}</strong>
              <a href={`/orders/${request.orderId}`}>{request.orderId}</a>
            </span>
            <span>
              <strong>{request.sku}</strong>
              <small>{request.itemDescription}</small>
            </span>
            <span>
              <strong>{request.selectedSupplier}</strong>
              <small>Priority {request.supplierPriority}</small>
            </span>
            <span>
              {request.shortfallQuantity} {request.unit}
            </span>
            <span
              className={`request-status ${request.status.toLowerCase().replace(" ", "-")}`}
            >
              {request.status}
            </span>
            <span>
              {displayDate(request.nextFollowUpAt)}
              <small>{request.followUpNumber} follow-ups sent</small>
            </span>
            <span className="request-actions">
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
  request,
  body,
  busy,
  onRecord,
}: {
  label: string;
  request: SupplierRequest;
  body: string;
  busy: boolean;
  onRecord: () => void;
}) => {
  const [draft, setDraft] = useState(body);
  const [opened, setOpened] = useState(false);
  return (
    <article className="settings-section">
      <h3>
        {label} · {request.selectedSupplier}
      </h3>
      <p>
        {request.supplierNumber} · {request.orderId}
      </p>
      <label>
        Message
        <textarea
          rows={5}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setOpened(false);
          }}
        />
      </label>
      <div className="button-row">
        {draft.trim() && (
          <a
            className="secondary-button"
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
          className="primary-button"
          disabled={busy || !opened}
          onClick={onRecord}
        >
          Mark sent
        </button>
      </div>
    </article>
  );
};

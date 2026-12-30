import { matchesOrderItem } from "../lib/order-item-search";
import { skuItemLabel } from "@kv-infra/shared";
import { useEffect, useState } from "react";
import type {
  Allocation,
  Order,
  OrderAction,
  OrderLine,
} from "@kv-infra/shared";

import {
  allocateOrderStock,
  apiErrorMessage,
  cancelAllocation,
  getOrder,
  listAllocations,
  runOrderStockCheck,
  shipOrder,
} from "../api/client";
import { formatDecimal } from "../lib/format-number";

const statusLabel = {
  READY_TO_RESERVE: "Ready to reserve",
  NEEDS_PACKING: "Needs packing",
  NEEDS_SUPPLIER: "Needs supplier",
  FULLY_RESERVED: "Ready",
} as const;

const actionLabel: Record<OrderAction, string> = {
  RESERVE_STOCK: "Reserve stock",
  START_PACKING: "Start packing",
  RECEIVE_MATERIAL: "Receive material",
  NO_ACTION: "Ready",
};

const actionHref = (action: OrderAction, orderId: string, line: OrderLine) => {
  const params = new URLSearchParams({
    sku: line.sku,
    orderId,
    orderLineId: line.orderLineId,
  });
  if (action === "START_PACKING") return `/packing/start?${params}`;
  if (action === "RECEIVE_MATERIAL") return `/receiving?${params}`;
  return null;
};

export const OrderDetailPage = ({ orderId }: { orderId: string }) => {
  const [itemSearch, setItemSearch] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [allocations, setAllocations] = useState<Allocation[]>([]);
  const [allocationDrafts, setAllocationDrafts] = useState<
    Record<string, number>
  >({});
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(false);
  const [mutating, setMutating] = useState("");

  const refresh = async () => {
    const [nextOrder, nextAllocations] = await Promise.all([
      getOrder(orderId),
      listAllocations(orderId),
    ]);
    setOrder(nextOrder);
    setAllocations(nextAllocations);
  };

  useEffect(() => {
    void refresh().catch((error) => setMessage(apiErrorMessage(error)));
  }, [orderId]);

  const checkStock = async () => {
    setChecking(true);
    setMessage("");
    try {
      setOrder(await runOrderStockCheck(orderId));
      setMessage("Stock position refreshed from Inventory.");
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setChecking(false);
    }
  };

  const reserve = async (line: OrderLine) => {
    const quantity =
      allocationDrafts[line.orderLineId] ??
      Math.min(line.availableQuantity, line.remainingQuantity);
    setMutating(line.orderLineId);
    setMessage("");
    try {
      const allocation = await allocateOrderStock(orderId, {
        orderLineId: line.orderLineId,
        quantity,
        notes: "Reserved from order detail",
      });
      await refresh();
      setMessage(
        `${allocation.allocationId} reserved ${quantity} ${line.unit}.`,
      );
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setMutating("");
    }
  };

  const cancel = async (allocation: Allocation) => {
    const reason = window.prompt(
      `Reason for cancelling ${allocation.allocationId}:`,
    );
    if (!reason || reason.trim().length < 2) return;
    setMutating(allocation.allocationId);
    setMessage("");
    try {
      await cancelAllocation(allocation.allocationId, { notes: reason });
      await refresh();
      setMessage(`${allocation.allocationId} cancelled and stock released.`);
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setMutating("");
    }
  };

  const ship = async () => {
    if (
      !window.confirm(
        "Mark this order as shipped and move it to Completed Orders?",
      )
    )
      return;
    setMutating("ship-order");
    setMessage("");
    try {
      setOrder(await shipOrder(orderId));
      setMessage("Order marked as shipped.");
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setMutating("");
    }
  };

  if (!order)
    return (
      <section className="page-panel">
        <p>{message || "Loading order…"}</p>
      </section>
    );

  const supplierShortfallLines = order.items.filter(
    (item) =>
      item.stockStatus === "NEEDS_SUPPLIER" &&
      item.shortfallQuantity > 0 &&
      (!item.supplierRequestStatus ||
        item.supplierRequestStatus === "RECEIVED"),
  );

  return (
    <section className="page-panel">
      <a className="back-link" href="/orders">
        ← Orders
      </a>
      <div className="page-title-row detail-title">
        <div>
          <h1>{order.customerName}</h1>
          <p>{order.orderId}</p>
        </div>
        <div className="detail-title-actions">
          {order.status === "COMPLETED" ? (
            <span className="stock-badge shipped">Shipped</span>
          ) : (
            <>
              <a
                className="secondary-button"
                href={`/orders/${encodeURIComponent(order.orderId)}/edit`}
              >
                Edit order
              </a>
              {supplierShortfallLines.length > 0 && (
                <a
                  className="secondary-button"
                  href={`/supplier-requests/group?orderId=${encodeURIComponent(order.orderId)}`}
                >
                  Request all shortfalls
                </a>
              )}
              {order.items.every(
                (item) =>
                  item.stockStatus === "FULLY_RESERVED" &&
                  item.remainingQuantity === 0,
              ) && (
                <button
                  className="primary-button"
                  aria-busy={mutating === "ship-order"}
                  disabled={Boolean(mutating)}
                  onClick={() => void ship()}
                >
                  {mutating === "ship-order" ? "Shipping…" : "Ship order"}
                </button>
              )}
            </>
          )}
          <a
            className="secondary-button sheet-link"
            href={order.sheetUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open Google Sheet ↗
          </a>
        </div>
      </div>
      <div className="metric-grid">
        <div>
          <span>Order date</span>
          <strong>{order.dateReceived}</strong>
        </div>
        <div>
          <span>Cartons</span>
          <strong>
            {order.items.some((item) => item.quantityPerCarton <= 0)
              ? "Missing"
              : order.totalCartons}
          </strong>
        </div>
        <div>
          <span>Total quantity</span>
          <strong>{order.totalQuantity}</strong>
        </div>
        <div>
          <span>Estimated gross weight</span>
          <strong>{order.grossWeight} kg</strong>
        </div>
        <div>
          <span>Estimated volume</span>
          <strong>{formatDecimal(order.volume)} CBM</strong>
        </div>
        <div>
          <span>Actual gross weight</span>
          <strong>
            {order.actualGrossWeight === null
              ? "—"
              : `${order.actualGrossWeight} kg`}
          </strong>
        </div>
        <div>
          <span>Actual volume</span>
          <strong>
            {order.actualVolume === null
              ? "—"
              : `${formatDecimal(order.actualVolume)} CBM`}
          </strong>
        </div>
      </div>
      {order.orderNotes && <div className="notice">{order.orderNotes}</div>}
      <div className="section-heading order-lines-heading">
        <h2>Stock check</h2>
        {order.status === "PENDING" && (
          <button
            className="secondary-button"
            aria-busy={checking}
            disabled={checking}
            onClick={checkStock}
          >
            {checking ? "Checking…" : "Refresh stock check"}
          </button>
        )}
      </div>
      {message && <div className="notice">{message}</div>}
      <input
        type="search"
        className="search-input"
        aria-label="Search items in this order"
        placeholder="Search SKU, item, OEM or model"
        value={itemSearch}
        onChange={(event) => setItemSearch(event.target.value)}
      />
      <div className="data-table" role="table" aria-label="Order stock check">
        <div
          className="order-stock-row order-stock-head mobile-record-head"
          role="row"
        >
          <span role="columnheader">SKU / item</span>
          <span role="columnheader">OEM</span>
          <span role="columnheader">Model</span>
          <span role="columnheader">Required</span>
          <span role="columnheader">Available</span>
          <span role="columnheader">Unpacked</span>
          <span role="columnheader">Reserved</span>
          <span role="columnheader">Shortfall</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Suggested action</span>
        </div>
        {!order.items.some((line) => matchesOrderItem(line, itemSearch)) && (
          <div className="table-empty">No matching order items.</div>
        )}
        {order.items
          .filter((line) => matchesOrderItem(line, itemSearch))
          .map((line) => (
            <div
              className="order-stock-row mobile-record"
              role="row"
              key={line.orderLineId}
            >
              <span role="cell" data-field="SKU / item" data-wide="true">
                <strong>{line.sku}</strong>
                <small>{line.itemDescription}</small>
              </span>
              <span role="cell" data-field="OEM">
                {line.oem ?? ""}
              </span>
              <span role="cell" data-field="Model">
                {line.model ?? ""}
              </span>
              <span role="cell" data-field="Required">
                {line.totalQuantity} {line.unit}
              </span>
              <span role="cell" data-field="Available">
                {line.availableQuantity}
              </span>
              <span role="cell" data-field="Unpacked">
                {line.unpackedQuantity}
              </span>
              <span role="cell" data-field="Reserved">
                {line.reservedQuantity}
              </span>
              <strong role="cell" data-field="Shortfall">
                {line.shortfallQuantity}
              </strong>
              <span
                role="cell"
                data-field="Status"
                className={`stock-badge ${line.stockStatus.toLowerCase()}`}
              >
                {statusLabel[line.stockStatus]}
              </span>
              <span
                role="cell"
                data-field="Suggested action"
                data-wide="true"
                className="line-actions"
              >
                {order.status === "PENDING" && (
                  <>
                    {actionHref(line.suggestedAction, order.orderId, line) ? (
                      <a
                        className="primary-button compact-action"
                        href={actionHref(
                          line.suggestedAction,
                          order.orderId,
                          line,
                        )!}
                      >
                        {actionLabel[line.suggestedAction]}
                      </a>
                    ) : (
                      <span className="action-state">
                        {line.suggestedAction === "NO_ACTION" &&
                        line.remainingQuantity > 0
                          ? "In packing"
                          : actionLabel[line.suggestedAction]}
                      </span>
                    )}
                    {line.alternativeActions
                      .filter(
                        (action) =>
                          action !== "NO_ACTION" && action !== "RESERVE_STOCK",
                      )
                      .slice(0, 2)
                      .map((action) => {
                        const href = actionHref(action, order.orderId, line);
                        return href ? (
                          <a
                            className="alternative-action"
                            href={href}
                            key={action}
                          >
                            {actionLabel[action]}
                          </a>
                        ) : (
                          <span
                            className="alternative-action is-disabled"
                            key={action}
                          >
                            {actionLabel[action]}
                          </span>
                        );
                      })}
                    {line.availableQuantity > 0 &&
                      line.remainingQuantity > 0 && (
                        <span className="allocation-controls">
                          <input
                            aria-label={`Reserve quantity for ${skuItemLabel(line)}`}
                            type="number"
                            min="0.000001"
                            max={Math.min(
                              line.availableQuantity,
                              line.remainingQuantity,
                            )}
                            step="any"
                            value={
                              allocationDrafts[line.orderLineId] ??
                              Math.min(
                                line.availableQuantity,
                                line.remainingQuantity,
                              )
                            }
                            onChange={(event) =>
                              setAllocationDrafts((current) => ({
                                ...current,
                                [line.orderLineId]:
                                  event.target.valueAsNumber || 0,
                              }))
                            }
                          />
                          <button
                            className="primary-button compact-action"
                            aria-busy={mutating === line.orderLineId}
                            disabled={
                              Boolean(mutating) ||
                              (allocationDrafts[line.orderLineId] ?? 1) <= 0
                            }
                            onClick={() => void reserve(line)}
                          >
                            {mutating === line.orderLineId
                              ? "Reserving…"
                              : "Reserve"}
                          </button>
                        </span>
                      )}
                  </>
                )}
              </span>
            </div>
          ))}
      </div>
      <div className="section-heading order-lines-heading">
        <h2>Allocation history</h2>
      </div>
      <div className="data-table" role="table" aria-label="Order allocations">
        <div
          className="allocation-row allocation-head mobile-record-head"
          role="row"
        >
          <span role="columnheader">Allocation</span>
          <span role="columnheader">SKU / item</span>
          <span role="columnheader">Quantity</span>
          <span role="columnheader">Status</span>
          <span role="columnheader">Notes</span>
          <span role="columnheader" />
        </div>
        {allocations.map((allocation) => (
          <div
            className="allocation-row mobile-record"
            role="row"
            key={allocation.allocationId}
          >
            <strong role="cell" data-field="Allocation" data-wide="true">
              {allocation.allocationId}
            </strong>
            <span role="cell" data-field="SKU / item" data-wide="true">
              <strong>{allocation.sku}</strong>
              <small>
                {[
                  allocation.itemDescription,
                  order.items.find((item) => item.sku === allocation.sku)
                    ?.model,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            </span>
            <span role="cell" data-field="Quantity">
              {allocation.quantityAssigned} {allocation.unit}
            </span>
            <span role="cell" data-field="Status">
              {allocation.cancelled ? "Cancelled" : "Active"}
            </span>
            <span role="cell" data-field="Notes" data-wide="true">
              {allocation.notes || "—"}
            </span>
            <span role="cell" data-field="Actions" data-wide="true">
              {!allocation.cancelled && order.status === "PENDING" && (
                <button
                  className="text-button danger-text"
                  aria-busy={mutating === allocation.allocationId}
                  disabled={Boolean(mutating)}
                  onClick={() => void cancel(allocation)}
                >
                  Cancel
                </button>
              )}
            </span>
          </div>
        ))}
        {allocations.length === 0 && (
          <div className="table-empty">No stock allocations yet.</div>
        )}
      </div>
    </section>
  );
};

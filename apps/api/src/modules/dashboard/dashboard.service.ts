import { skuItemLabel, orderLabel } from "@kv-infra/shared";
import {
  dashboardSchema,
  hasMissingSkuPackingDetails,
  type Dashboard,
} from "@kv-infra/shared";

import type { OrderService } from "../orders/order.service.js";
import type { PackingService } from "../packing/packing.service.js";
import type { ReceivingService } from "../receiving/receiving.service.js";
import type { SupplierRequestRepository } from "../supplier-requests/supplier-request.repository.js";
import type { SkuService } from "../sku/sku.service.js";

type DashboardAction = Dashboard["actions"][number];

const orderReadiness = (
  order: Awaited<ReturnType<OrderService["list"]>>[number],
): Dashboard["orders"][number]["readiness"] => {
  if (order.items.every((item) => item.remainingQuantity === 0))
    return "READY_TO_SHIP";
  if (order.items.some((item) => item.stockStatus === "NEEDS_SUPPLIER"))
    return "NEEDS_SUPPLIER";
  if (order.items.some((item) => item.stockStatus === "NEEDS_PACKING"))
    return "NEEDS_PACKING";
  if (order.items.some((item) => item.stockStatus === "READY_TO_RESERVE"))
    return "READY_TO_RESERVE";
  return "IN_PROGRESS";
};

export class DashboardService {
  constructor(
    private readonly orders: Pick<OrderService, "list">,
    private readonly packing: Pick<PackingService, "list">,
    private readonly supplierRequests: Pick<
      SupplierRequestRepository,
      "snapshot"
    >,
    private readonly receiving: Pick<ReceivingService, "recent">,
    private readonly skus: Pick<SkuService, "list">,
  ) {}

  async get() {
    const [orders, packing, requests, receipts, skus] = await Promise.all([
      this.orders.list(),
      this.packing.list(),
      this.supplierRequests.snapshot(),
      this.receiving.recent(6),
      this.skus.list(),
    ]);
    const skuModels = new Map(skus.map(({ sku, model }) => [sku, model]));
    const orderNames = new Map(
      orders.map(({ orderId, customerName }) => [orderId, customerName]),
    );
    const pendingOrders = orders.filter((order) => order.status === "PENDING");
    const completedOrders = orders.filter(
      (order) => order.status === "COMPLETED",
    );
    const activePacking = packing.sessions.filter(
      (session) => session.status === "IN PACKING",
    );
    const activeRequests = requests.records.filter(
      (request) =>
        request.status !== "RECEIVED" &&
        request.status !== "UNLINKED" &&
        pendingOrders.some((order) => order.orderId === request.orderId),
    );
    const dueFollowUps = activeRequests.filter(
      (request) =>
        request.followUpEnabled &&
        request.nextFollowUpAt &&
        new Date(request.nextFollowUpAt) <= new Date(),
    );
    const unsentRequests = activeRequests.filter(
      (request) => request.status === "DRAFT",
    );
    const supplierLines = pendingOrders.flatMap((order) =>
      order.items.flatMap((line) =>
        line.stockStatus === "NEEDS_SUPPLIER" ? [{ order, line }] : [],
      ),
    );
    const readyToShip = pendingOrders.filter((order) =>
      order.items.every((line) => line.remainingQuantity === 0),
    );

    const actions: DashboardAction[] = [];
    if (unsentRequests.length > 0)
      actions.push({
        id: "send-failures",
        title: `Review ${unsentRequests.length} unsent supplier request lines`,
        detail: "Supplier messages are waiting for operator attention.",
        href: "/supplier-requests",
        tone: "URGENT",
      });
    if (dueFollowUps.length > 0)
      actions.push({
        id: "due-followups",
        title: `${dueFollowUps.length} supplier ${dueFollowUps.length === 1 ? "follow-up is" : "follow-ups are"} due`,
        detail: "Review and send the scheduled three-day follow-ups.",
        href: "/supplier-requests",
        tone: "URGENT",
      });
    activePacking.slice(0, 3).forEach((session) =>
      actions.push({
        id: `finish-${session.packingId}`,
        title: `Finish packing ${skuItemLabel({ ...session, model: skuModels.get(session.sku) })}`,
        detail: `${session.quantityTaken} ${session.unit} is currently in QA${session.orderId ? ` for ${orderLabel({ orderId: session.orderId, customerName: orderNames.get(session.orderId) })}` : ""}.`,
        href: `/packing/${encodeURIComponent(session.packingId)}/finish`,
        tone: "ATTENTION",
      }),
    );
    const missingModels = skus.filter((sku) => !sku.model?.trim()).length;
    if (missingModels)
      actions.push({
        id: "fill-missing-models",
        title: `Update models for ${missingModels} SKU${missingModels === 1 ? "" : "s"}`,
        detail:
          "Open the SKU list to assign an OEM-specific model to items missing one.",
        href: "/skus?missingModel=1",
        tone: "ATTENTION",
      });
    skus
      .filter(hasMissingSkuPackingDetails)
      .slice(0, 3)
      .forEach((sku) =>
        actions.push({
          id: `fill-sku-${sku.sku}`,
          title: `Fill missing values for ${skuItemLabel(sku)}`,
          detail: "Packing quantity, weight, or dimensions are missing.",
          href: `/skus?sku=${encodeURIComponent(sku.sku)}`,
          tone: "ATTENTION",
        }),
      );
    readyToShip.slice(0, 3).forEach((order) =>
      actions.push({
        id: `ship-${order.orderId}`,
        title: `Ship ${order.orderId} for ${order.customerName}`,
        detail: "Every line is packed and fully reserved.",
        href: `/orders/${encodeURIComponent(order.orderId)}`,
        tone: "READY",
      }),
    );
    pendingOrders
      .filter((order) =>
        order.items.some(
          (line) =>
            line.stockStatus === "NEEDS_SUPPLIER" &&
            (!line.supplierRequestStatus ||
              line.supplierRequestStatus === "RECEIVED"),
        ),
      )
      .slice(0, 3)
      .forEach((order) =>
        actions.push({
          id: `supplier-${order.orderId}`,
          title: `Request supplier stock for ${orderLabel(order)}`,
          detail: order.items
            .filter(
              (line) =>
                line.stockStatus === "NEEDS_SUPPLIER" &&
                (!line.supplierRequestStatus ||
                  line.supplierRequestStatus === "RECEIVED"),
            )
            .map((line) =>
              skuItemLabel({
                ...line,
                model: line.model ?? skuModels.get(line.sku),
              }),
            )
            .join("; "),
          href: `/supplier-requests/group?orderId=${encodeURIComponent(order.orderId)}`,
          tone: "ATTENTION",
        }),
      );
    pendingOrders
      .flatMap((order) =>
        order.items.flatMap((line) =>
          line.stockStatus === "NEEDS_PACKING" && line.unpackedQuantity > 0
            ? [{ order, line }]
            : [],
        ),
      )
      .slice(0, 3)
      .forEach(({ order, line }) =>
        actions.push({
          id: `pack-${line.orderLineId}`,
          title: `Pack ${skuItemLabel({ ...line, model: line.model ?? skuModels.get(line.sku) })}`,
          detail: `${line.unpackedQuantity} ${line.unit} is unpacked for ${orderLabel(order)}.`,
          href: `/packing/start?sku=${encodeURIComponent(line.sku)}&orderId=${encodeURIComponent(order.orderId)}&orderLineId=${encodeURIComponent(line.orderLineId)}`,
          tone: "ATTENTION",
        }),
      );
    pendingOrders
      .flatMap((order) =>
        order.items.flatMap((line) =>
          line.stockStatus === "READY_TO_RESERVE" && line.remainingQuantity > 0
            ? [{ order, line }]
            : [],
        ),
      )
      .slice(0, 3)
      .forEach(({ order, line }) =>
        actions.push({
          id: `reserve-${line.orderLineId}`,
          title: `Reserve stock for ${orderLabel(order)}`,
          detail: `${line.remainingQuantity} ${line.unit} of ${skuItemLabel(line)} is ready.`,
          href: `/orders/${encodeURIComponent(order.orderId)}`,
          tone: "READY",
        }),
      );
    if (actions.length === 0)
      actions.push({
        id: "review-inventory",
        title: "Review inventory positions",
        detail: "No urgent workflow action is currently waiting.",
        href: "/inventory",
        tone: "ROUTINE",
      });

    const activity: Dashboard["activity"] = [
      ...receipts.map((receipt) => ({
        id: receipt.receiptId,
        kind: "RECEIVING" as const,
        date: receipt.date,
        title: `Received ${skuItemLabel({ ...receipt, model: skuModels.get(receipt.sku) })}`,
        detail: `${receipt.quantityReceived} ${receipt.unit} from ${receipt.supplier}`,
        href: "/receiving",
      })),
      ...packing.sessions.slice(0, 6).map((session) => ({
        id: session.packingId,
        kind: "PACKING" as const,
        date: session.date,
        title:
          session.status === "FINISHED"
            ? `Packed ${skuItemLabel({ ...session, model: skuModels.get(session.sku) })}`
            : `Started packing ${skuItemLabel({ ...session, model: skuModels.get(session.sku) })}`,
        detail:
          session.status === "FINISHED"
            ? `${session.goodQuantity} ${session.unit} passed QA`
            : `${session.quantityTaken} ${session.unit} in progress`,
        href:
          session.status === "FINISHED"
            ? "/packing"
            : `/packing/${encodeURIComponent(session.packingId)}/finish`,
      })),
    ]
      .sort(
        (left, right) =>
          right.date.localeCompare(left.date) ||
          right.id.localeCompare(left.id),
      )
      .slice(0, 6);

    return dashboardSchema.parse({
      summary: {
        pendingOrders: pendingOrders.length,
        completedOrders: completedOrders.length,
        readyToShipOrders: readyToShip.length,
        supplierShortfallLines: supplierLines.length,
        activePackingSessions: activePacking.length,
        unpackedSkus: packing.unpackedInventory.length,
        dueFollowUps: dueFollowUps.length,
        unsentRequests: unsentRequests.length,
      },
      actions: actions.slice(0, 10),
      orders: pendingOrders
        .sort((left, right) => right.orderId.localeCompare(left.orderId))
        .slice(0, 6)
        .map((order) => ({
          orderId: order.orderId,
          customerName: order.customerName,
          dateReceived: order.dateReceived,
          lineCount: order.items.length,
          totalCartons: order.totalCartons,
          hasMissingCartons: order.items.some(
            (item) => item.quantityPerCarton <= 0,
          ),
          totalQuantity: order.totalQuantity,
          readiness: orderReadiness(order),
        })),
      activity,
    });
  }
}

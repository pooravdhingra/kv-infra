import {
  bulkCreateSupplierRequestsSchema,
  recordSupplierMessageSchema,
  normalizeContact,
  initialOrderMessage,
  supplierRequestSchema,
  updateSupplierRequestNotesSchema,
  type SupplierRequest,
} from "@kv-infra/shared";

import { env } from "../../config/env.js";
import { AppError } from "../../lib/app-error.js";
import type { OrderService } from "../orders/order.service.js";
import type { SupplierService } from "../suppliers/supplier.service.js";
import type {
  SupplierRequestRecord,
  SupplierRequestRepository,
} from "./supplier-request.repository.js";

const requestPattern = /^REQ-(\d{4})-(\d{4,})$/;

export const nextSupplierRequestId = (year: number, ids: string[]) => {
  const highest = ids.reduce((max, id) => {
    const match = requestPattern.exec(id);
    return match && Number(match[1]) === year
      ? Math.max(max, Number(match[2]))
      : max;
  }, 0);
  return `REQ-${year}-${String(highest + 1).padStart(4, "0")}`;
};

const plusThreeDays = (iso: string) => {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + 3);
  return date.toISOString();
};

const isDue = (record: SupplierRequestRecord, now: string) =>
  (record.status === "SENT" || record.status === "CONFIRMED") &&
  record.followUpEnabled &&
  record.nextFollowUpAt !== null &&
  Date.parse(record.nextFollowUpAt) <= Date.parse(now);

export class SupplierRequestService {
  private mutationQueue: Promise<unknown> = Promise.resolve();

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.mutationQueue.then(operation);
    this.mutationQueue = result.catch(() => {});
    return result;
  }

  private readonly completedBulk = new Map<string, SupplierRequest[]>();

  constructor(
    private readonly repository: SupplierRequestRepository,
    private readonly orders: Pick<
      OrderService,
      "list" | "setSupplierRequestStatus"
    >,
    private readonly suppliers: Pick<SupplierService, "forSku">,
    private readonly now = () => new Date(),
  ) {}

  private async hydrate(
    records: SupplierRequestRecord[],
  ): Promise<SupplierRequest[]> {
    const orders = await this.orders.list();
    const now = this.now().toISOString();
    const orderMap = new Map(orders.map((order) => [order.orderId, order]));
    return records.map((record) => {
      const order = orderMap.get(record.orderId);
      const line = order?.items.find(
        (item) => item.orderLineId === record.orderLineId,
      );
      if (!order || !line)
        throw new AppError(
          409,
          "SUPPLIER_REQUEST_ORDER_MISSING",
          `${record.requestId} references a missing order line`,
        );
      return supplierRequestSchema.parse({
        ...record,
        customerName: order.customerName,
        model: line.model,
        orderPending: order.status === "PENDING",
        unit: line.unit,
        followUpDue: order.status !== "COMPLETED" && isDue(record, now),
      });
    });
  }

  async list() {
    const snapshot = await this.repository.snapshot();
    return (
      await this.hydrate(
        snapshot.records.filter((record) => record.status !== "UNLINKED"),
      )
    ).sort((left, right) => right.requestId.localeCompare(left.requestId));
  }

  unlinkForLine(orderId: string, orderLineId: string) {
    return this.serialize(() => this.unlinkRequests(orderId, orderLineId));
  }

  private async unlinkRequests(orderId: string, orderLineId: string) {
    const records = (await this.repository.snapshot()).records.filter(
      (record) =>
        record.orderId === orderId &&
        record.orderLineId === orderLineId &&
        record.status !== "UNLINKED",
    );
    for (const record of records)
      await this.repository.update({
        ...record,
        status: "UNLINKED",
        followUpEnabled: false,
        nextFollowUpAt: null,
        notes: [
          record.notes,
          `[UNLINKED FROM ${orderId}/${orderLineId}] Order line removed by operator`,
        ]
          .filter(Boolean)
          .join("\n"),
      });
    return records.length;
  }

  async pending() {
    return (await this.list()).filter(
      (request) => request.status !== "RECEIVED",
    );
  }

  createBulk(input: unknown, idempotencyKey?: string) {
    return this.serialize(() => this.createDrafts(input, idempotencyKey));
  }

  private async createDrafts(input: unknown, idempotencyKey?: string) {
    if (idempotencyKey && this.completedBulk.has(idempotencyKey))
      return this.completedBulk.get(idempotencyKey)!;
    const batch = bulkCreateSupplierRequestsSchema.parse(input);
    const [orders, snapshot] = await Promise.all([
      this.orders.list(),
      this.repository.snapshot(),
    ]);
    const seenLines = new Set<string>();
    const allocatedIds = snapshot.records.map((item) => item.requestId);
    const prepared = await Promise.all(
      batch.requests.map(async (request, index) => {
        const lineKey = `${request.orderId}\u0000${request.orderLineId}`;
        if (seenLines.has(lineKey))
          throw new AppError(
            409,
            "DUPLICATE_BULK_REQUEST_LINE",
            `Order line ${request.orderLineId} appears more than once`,
          );
        seenLines.add(lineKey);
        const order = orders.find((item) => item.orderId === request.orderId);
        if (!order)
          throw new AppError(
            404,
            "ORDER_NOT_FOUND",
            `Order ${request.orderId} was not found`,
          );
        if (order.status === "COMPLETED")
          throw new AppError(
            409,
            "ORDER_COMPLETED",
            `${order.orderId} has already been shipped`,
          );
        const line = order.items.find(
          (item) => item.orderLineId === request.orderLineId,
        );
        if (!line)
          throw new AppError(
            404,
            "ORDER_LINE_NOT_FOUND",
            `Order line ${request.orderLineId} was not found`,
          );
        if (
          line.stockStatus === "READY_TO_RESERVE" ||
          line.stockStatus === "NEEDS_PACKING" ||
          line.shortfallQuantity <= 0 ||
          request.quantity > line.shortfallQuantity
        )
          throw new AppError(
            409,
            "INVALID_SUPPLIER_REQUEST",
            "Requested quantity exceeds the current supplier shortfall",
          );
        const supplier = (await this.suppliers.forSku(line.sku)).find(
          (item) => item.number === request.supplierNumber,
        );
        if (
          !supplier ||
          !/^[1-9]\d{6,14}$/.test(
            normalizeContact(
              supplier.number,
              env.WHATSAPP_DEFAULT_COUNTRY_CODE,
            ),
          )
        )
          throw new AppError(
            409,
            "INVALID_SUPPLIER",
            `Choose a supplier with a valid phone number for ${line.sku}`,
          );
        const active = snapshot.records.find(
          (item) =>
            item.orderLineId === line.orderLineId &&
            item.status !== "RECEIVED" &&
            item.status !== "UNLINKED",
        );
        if (active)
          throw new AppError(
            409,
            "SUPPLIER_REQUEST_EXISTS",
            `${active.requestId} is already active for this order line`,
          );
        const requestId = nextSupplierRequestId(
          this.now().getFullYear(),
          allocatedIds,
        );
        allocatedIds.push(requestId);
        return { index, requestId, request, order, line, supplier };
      }),
    );

    const groups = new Map<string, typeof prepared>();
    prepared.forEach((item) => {
      const group =
        groups.get(
          normalizeContact(
            item.supplier.number,
            env.WHATSAPP_DEFAULT_COUNTRY_CODE,
          ),
        ) ?? [];
      group.push(item);
      groups.set(
        normalizeContact(
          item.supplier.number,
          env.WHATSAPP_DEFAULT_COUNTRY_CODE,
        ),
        group,
      );
    });
    const results: SupplierRequest[] = [];
    const drafts: SupplierRequestRecord[] = [];
    for (const group of groups.values()) {
      const records = group.map(
        ({ index, requestId, request, order, line, supplier }) => {
          const record: SupplierRequestRecord = {
            rowNumber: snapshot.nextRowNumber + index,
            requestId,
            orderId: order.orderId,
            orderLineId: line.orderLineId,
            sku: line.sku,
            itemDescription: line.itemDescription,
            requiredQuantity: line.totalQuantity,
            availableQuantity: line.availableQuantity,
            shortfallQuantity: request.quantity,
            selectedSupplier: supplier.name,
            supplierNumber: normalizeContact(
              supplier.number,
              env.WHATSAPP_DEFAULT_COUNTRY_CODE,
            ),
            supplierPriority: supplier.priority,
            lastMessageAt: null,
            nextFollowUpAt: null,
            status: "DRAFT",
            followUpEnabled: request.followUpEnabled,
            notes: request.notes,
            messageGroupId: group[0]!.requestId,
            messageBody:
              request.messageBody ??
              initialOrderMessage([
                {
                  itemDescription: line.itemDescription,
                  model: line.model,
                  sku: line.sku,
                  quantity: request.quantity,
                  unit: line.unit,
                },
              ]),
            followUpNumber: 0,
            deliveryConfirmationPending: false,
          };
          return record;
        },
      );
      drafts.push(...records);
      results.push(
        ...records.map((record, index) =>
          supplierRequestSchema.parse({
            ...record,
            unit: group[index]!.line.unit,
            customerName: group[index]!.order.customerName,
            model: group[index]!.line.model,
            followUpDue: false,
            orderPending: true,
          }),
        ),
      );
    }
    await this.repository.writeMany(drafts);
    if (idempotencyKey) this.completedBulk.set(idempotencyKey, results);
    for (const draft of drafts)
      await this.orders.setSupplierRequestStatus(
        draft.orderId,
        draft.orderLineId,
        "DRAFT",
      );
    results.sort(
      (left, right) =>
        prepared.find((item) => item.requestId === left.requestId)!.index -
        prepared.find((item) => item.requestId === right.requestId)!.index,
    );
    if (idempotencyKey) this.completedBulk.set(idempotencyKey, results);
    return results;
  }

  private async findRecord(requestId: string) {
    const record = (await this.repository.snapshot()).records.find(
      (item) => item.requestId === requestId,
    );
    if (!record)
      throw new AppError(
        404,
        "SUPPLIER_REQUEST_NOT_FOUND",
        `Supplier request ${requestId} was not found`,
      );
    return record;
  }

  markConfirmed(requestId: string, input: unknown) {
    return this.serialize(() => this.confirmRequest(requestId, input));
  }

  private async confirmRequest(requestId: string, input: unknown) {
    const { notes } = updateSupplierRequestNotesSchema.parse(input);
    const record = await this.findRecord(requestId);
    if (record.status !== "SENT" && record.status !== "CONFIRMED")
      throw new AppError(
        409,
        "REQUEST_RECEIVED",
        "Record the initial send before confirming a pending request",
      );
    const updated = {
      ...record,
      status: "CONFIRMED" as const,
      notes: [record.notes, notes].filter(Boolean).join("\n"),
    };
    await this.repository.update(updated);
    await this.orders.setSupplierRequestStatus(
      record.orderId,
      record.orderLineId,
      "CONFIRMED",
    );
    return (await this.hydrate([updated]))[0]!;
  }

  private async receiveRequest(
    requestId: string,
    input: unknown,
    delivery = false,
  ) {
    const { notes } = updateSupplierRequestNotesSchema.parse(input);
    const record = await this.findRecord(requestId);
    const updated = {
      ...record,
      status: "RECEIVED" as const,
      deliveryConfirmationPending:
        record.deliveryConfirmationPending ||
        (delivery && record.lastMessageAt !== null),
      followUpEnabled: false,
      nextFollowUpAt: null,
      notes: [record.notes, notes].filter(Boolean).join("\n"),
    };
    await this.repository.update(updated);
    await this.orders.setSupplierRequestStatus(
      record.orderId,
      record.orderLineId,
      "RECEIVED",
    );
    return (await this.hydrate([updated]))[0]!;
  }

  async markReceivedForLine(
    orderId: string,
    orderLineId: string,
    sendDeliveryConfirmation = false,
  ) {
    return this.serialize(() =>
      this.receiveLine(orderId, orderLineId, sendDeliveryConfirmation),
    );
  }

  private async receiveLine(
    orderId: string,
    orderLineId: string,
    prepareDeliveryConfirmation: boolean,
  ) {
    const active = (await this.repository.snapshot()).records.filter(
      (item) =>
        item.orderId === orderId &&
        item.orderLineId === orderLineId &&
        item.status !== "RECEIVED",
    );
    for (const record of active)
      await this.receiveRequest(
        record.requestId,
        {},
        prepareDeliveryConfirmation,
      );
  }

  markReceived(requestId: string, input: unknown = {}) {
    return this.serialize(() => this.receiveRequest(requestId, input));
  }

  disableFollowUps(requestId: string, input: unknown) {
    return this.serialize(() => this.stopFollowUps(requestId, input));
  }

  private async stopFollowUps(requestId: string, input: unknown) {
    const { notes } = updateSupplierRequestNotesSchema.parse(input);
    const record = await this.findRecord(requestId);
    const updated = {
      ...record,
      followUpEnabled: false,
      nextFollowUpAt: null,
      notes: [record.notes, notes].filter(Boolean).join("\n"),
    };
    await this.repository.update(updated);
    return (await this.hydrate([updated]))[0]!;
  }

  recordMessage(requestId: string, input: unknown) {
    return this.serialize(async () => {
      const { kind, expectedFollowUpAt, expectedRequestIds } =
        recordSupplierMessageSchema.parse(input);
      const { records } = await this.repository.snapshot();
      const record = records.find((item) => item.requestId === requestId);
      if (!record || record.status === "UNLINKED")
        throw new AppError(
          404,
          "SUPPLIER_REQUEST_NOT_FOUND",
          "Request is unavailable",
        );
      if (kind === "delivery") {
        if (record.deliveryConfirmationPending)
          await this.repository.update({
            ...record,
            deliveryConfirmationPending: false,
          });
        return;
      }
      const now = this.now().toISOString();
      if (kind === "follow-up") {
        if (
          !expectedFollowUpAt ||
          expectedFollowUpAt !== record.nextFollowUpAt ||
          !isDue(record, now)
        )
          throw new AppError(
            409,
            "FOLLOW_UP_NOT_DUE",
            "Refresh the queue. This follow-up is no longer due.",
          );
        const order = (await this.orders.list()).find(
          (item) => item.orderId === record.orderId,
        );
        if (order?.status !== "PENDING")
          throw new AppError(
            409,
            "ORDER_COMPLETED",
            "This order is no longer pending",
          );
        await this.repository.update({
          ...record,
          lastMessageAt: now,
          nextFollowUpAt: plusThreeDays(now),
          followUpNumber: record.followUpNumber + 1,
        });
        return;
      }
      const group = records.filter(
        (item) => item.supplierNumber === record.supplierNumber,
      );
      const pendingOrders = new Set(
        (await this.orders.list())
          .filter((order) => order.status === "PENDING")
          .map((order) => order.orderId),
      );
      const drafts = group.filter(
        (item) => item.status === "DRAFT" && pendingOrders.has(item.orderId),
      );
      const reviewed = group.filter((item) =>
        expectedRequestIds?.includes(item.requestId),
      );
      const alreadyRecorded =
        reviewed.length === expectedRequestIds?.length &&
        reviewed.every(
          (item) =>
            item.status === "SENT" ||
            item.status === "CONFIRMED" ||
            item.status === "RECEIVED",
        );
      if (alreadyRecorded) {
        for (const item of reviewed) {
          if (item.status === "SENT" && pendingOrders.has(item.orderId))
            await this.orders.setSupplierRequestStatus(
              item.orderId,
              item.orderLineId,
              "SENT",
            );
        }
        return;
      }
      if (
        !drafts.length ||
        record.status !== "DRAFT" ||
        !expectedRequestIds ||
        JSON.stringify(drafts.map((item) => item.requestId).sort()) !==
          JSON.stringify([...expectedRequestIds].sort())
      )
        throw new AppError(
          409,
          "MESSAGE_GROUP_CHANGED",
          "Refresh the queue and review the remaining draft lines.",
        );
      await this.repository.writeMany(
        drafts.map((item) => ({
          ...item,
          status: "SENT",
          lastMessageAt: now,
          nextFollowUpAt: item.followUpEnabled ? plusThreeDays(now) : null,
        })),
      );
      for (const item of drafts)
        await this.orders.setSupplierRequestStatus(
          item.orderId,
          item.orderLineId,
          "SENT",
        );
    });
  }
}

import { describe, expect, it } from "vitest";
import {
  combineInitialOrderMessages,
  followUpMessage,
  initialOrderMessage,
  whatsappWebDraftUrl,
} from "@kv-infra/shared";

import {
  nextSupplierRequestId,
  SupplierRequestService,
} from "./supplier-request.service.js";
import type { SupplierRequestRecord } from "./supplier-request.repository.js";

describe("supplier request messages", () => {
  it("unlinks supplier requests and disables follow-ups without deleting them", async () => {
    const record: SupplierRequestRecord = {
      rowNumber: 2,
      requestId: "REQ-2026-0001",
      orderId: "ORD-2026-0001",
      orderLineId: "ORD-2026-0001-L001",
      sku: "KV-000001",
      itemDescription: "FLANGE BIG",
      requiredQuantity: 1000,
      availableQuantity: 0,
      shortfallQuantity: 1000,
      selectedSupplier: "ABC",
      supplierNumber: "9810525118",
      supplierPriority: 1,
      lastMessageAt: "2026-08-04T10:00:00.000Z",
      nextFollowUpAt: "2026-08-07T10:00:00.000Z",
      status: "SENT",
      followUpEnabled: true,
      notes: "",
      messageGroupId: "REQ-2026-0001",
      messageBody: "Draft",
      deliveryConfirmationPending: false,
      followUpNumber: 0,
    };
    let updated: SupplierRequestRecord | null = null;
    const service = new SupplierRequestService(
      {
        snapshot: async () => ({ records: [record], nextRowNumber: 3 }),
        writeMany: async () => undefined,
        update: async (next) => {
          updated = next;
        },
      },
      {} as never,
      {} as never,
    );

    await expect(
      service.unlinkForLine(record.orderId, record.orderLineId),
    ).resolves.toBe(1);
    expect(updated).toMatchObject({
      status: "UNLINKED",
      followUpEnabled: false,
      nextFollowUpAt: null,
    });
  });

  it("uses the approved initial-order wording", () => {
    expect(
      initialOrderMessage([
        {
          itemDescription: "Flange big compact",
          quantity: 1000,
          unit: "pcs",
        },
        {
          itemDescription: "Flange small compact",
          quantity: 2000,
          unit: "pcs",
        },
      ]),
    ).toBe(
      "Hello Bhaiya, how are you? Please note new order:\n\n1. FLANGE BIG COMPACT - 1000 PCS\n2. FLANGE SMALL COMPACT - 2000 PCS\n\nKab tak bhijva sakte ho?",
    );
  });

  it("includes model and SKU in generated initial and follow-up text", () => {
    const items = [
      {
        itemDescription: "Oil pump",
        model: "Apache",
        sku: "KV-T0002",
        quantity: 12,
        unit: "pcs",
      },
    ];
    expect(initialOrderMessage(items)).toContain(
      "OIL PUMP · APACHE · KV-T0002 - 12 PCS",
    );
    expect(followUpMessage(items)).toContain(
      "Oil pump · Apache · KV-T0002 - 12 pcs",
    );
  });

  it("uses the approved follow-up wording", () => {
    expect(
      followUpMessage([
        {
          itemDescription: "abc",
          quantity: 1000,
          unit: "pcs",
        },
        {
          itemDescription: "xyz",
          quantity: 2000,
          unit: "pcs",
        },
      ]),
    ).toBe(
      "Hello Bhaiya, ye items pending hain:\n\n1. abc - 1000 pcs\n2. xyz - 2000 pcs\n\nkab tak bhijvaoge?",
    );
  });

  it("increments yearly request IDs", () => {
    expect(
      nextSupplierRequestId(2026, ["REQ-2025-0100", "REQ-2026-0009"]),
    ).toBe("REQ-2026-0010");
  });

  it("combines edited item lines for one supplier into one message", () => {
    expect(
      combineInitialOrderMessages([
        {
          messageBody:
            "Hello Bhaiya, how are you? Please note new order:\n\n1. FLANGE BIG COMPACT - 7500 PCS URGENT\n\nKab tak bhijva sakte ho?",
          item: {
            itemDescription: "Flange big compact",
            quantity: 7500,
            unit: "pcs",
          },
        },
        {
          messageBody: initialOrderMessage([
            {
              itemDescription: "Flange small compact",
              quantity: 15000,
              unit: "pcs",
            },
          ]),
          item: {
            itemDescription: "Flange small compact",
            quantity: 15000,
            unit: "pcs",
          },
        },
      ]),
    ).toBe(
      "Hello Bhaiya, how are you? Please note new order:\n\n1. FLANGE BIG COMPACT - 7500 PCS URGENT\n2. FLANGE SMALL COMPACT - 15000 PCS\n\nKab tak bhijva sakte ho?",
    );
  });

  it("sums a supplier's repeated SKU, keeps different SKUs separate and keeps operator notes", () => {
    const first = {
      sku: "KV-T0002",
      model: "Apache",
      itemDescription: "Oil pump",
      quantity: 3,
      unit: "pcs",
    };
    const second = { ...first, quantity: 9 };
    const other = { ...first, sku: "KV-T0003", quantity: 8 };
    const combined = combineInitialOrderMessages([
      {
        item: first,
        messageBody: initialOrderMessage([first]).replace(
          "3 PCS",
          "3 PCS URGENT",
        ),
      },
      {
        item: second,
        messageBody: initialOrderMessage([
          { itemDescription: second.itemDescription, quantity: 9, unit: "pcs" },
        ]),
      },
      { item: other, messageBody: initialOrderMessage([other]) },
    ]);
    expect(combined).toContain(
      "1. OIL PUMP · APACHE · KV-T0002 - 12 PCS (order-line notes: URGENT)",
    );
    expect(combined).toContain("2. OIL PUMP · APACHE · KV-T0003 - 8 PCS");
    expect(combined.match(/KV-T0002/g)).toHaveLength(1);
  });

  it("encodes the recipient and entire draft without sending", () => {
    const url = new URL(
      whatsappWebDraftUrl("910987654321", "Hello & goodbye\nनमस्ते"),
    );
    expect(url.origin).toBe("https://web.whatsapp.com");
    expect(url.searchParams.get("phone")).toBe("910987654321");
    expect(url.searchParams.get("text")).toBe("Hello & goodbye\nनमस्ते");
  });

  it("records a single send across supplier drafts from different orders and blocks stale confirmations", async () => {
    const records: SupplierRequestRecord[] = [];
    let now = new Date("2026-08-04T10:00:00.000Z");
    const save = (record: SupplierRequestRecord) => {
      records[record.rowNumber - 2] = record;
    };
    const statuses: string[] = [];
    const line = (orderLineId: string, sku: string, description: string) => ({
      orderLineId,
      sku,
      itemDescription: description,
      shortfallQuantity: 1000,
      totalQuantity: 1000,
      availableQuantity: 0,
      unit: "pcs" as const,
    });
    const service = new SupplierRequestService(
      {
        snapshot: async () => ({ records, nextRowNumber: records.length + 2 }),
        writeMany: async (next) => {
          next.forEach(save);
        },
        update: async (record) => save(record),
      },
      {
        list: async () => [
          {
            orderId: "ORD-2026-0002",
            status: "PENDING",
            customerName: "Test customer",
            items: [line("ORD-2026-0002-L001", "KV-000001", "Flange big")],
          } as never,
          {
            orderId: "ORD-2026-0003",
            status: "PENDING",
            customerName: "Second test customer",
            items: [line("ORD-2026-0003-L001", "KV-000002", "Flange small")],
          } as never,
        ],
        setSupplierRequestStatus: async (_orderId, orderLineId) => {
          statuses.push(orderLineId);
        },
      },
      {
        forSku: async (sku) => [
          {
            sku,
            itemDescription: "Flange",
            name: "ABC Supplier",
            number: sku === "KV-000001" ? "9810525118" : "+91 98105 25118",
            priority: 1,
          },
        ],
      },
      () => now,
    );

    const firstBatch = await service.createBulk({
      requests: [
        {
          orderId: "ORD-2026-0002",
          orderLineId: "ORD-2026-0002-L001",
          supplierNumber: "9810525118",
          quantity: 1000,
          messageBody: initialOrderMessage([
            { itemDescription: "Flange big", quantity: 1000, unit: "pcs" },
          ]),
          followUpEnabled: true,
          notes: "",
        },
      ],
    });
    const secondBatch = await service.createBulk({
      requests: [
        {
          orderId: "ORD-2026-0003",
          orderLineId: "ORD-2026-0003-L001",
          supplierNumber: "+91 98105 25118",
          quantity: 1000,
          messageBody: initialOrderMessage([
            { itemDescription: "Flange small", quantity: 1000, unit: "pcs" },
          ]),
          followUpEnabled: true,
          notes: "",
        },
      ],
    });

    expect(
      records.every(
        (record) => record.status === "DRAFT" && record.nextFollowUpAt === null,
      ),
    ).toBe(true);
    expect(new Set(records.map((record) => record.messageGroupId)).size).toBe(
      2,
    );
    expect(new Set(records.map((record) => record.supplierNumber)).size).toBe(
      1,
    );
    const first = records[0]!;
    await expect(
      service.recordMessage(first.requestId, {
        kind: "initial",
        expectedRequestIds: [first.requestId],
      }),
    ).rejects.toMatchObject({ code: "MESSAGE_GROUP_CHANGED" });
    const input = {
      kind: "initial",
      expectedRequestIds: records.map((record) => record.requestId),
    };
    await service.recordMessage(first.requestId, input);
    await service.recordMessage(first.requestId, input);
    expect(
      records.every(
        (record) =>
          record.status === "SENT" &&
          record.nextFollowUpAt === "2026-08-07T10:00:00.000Z",
      ),
    ).toBe(true);
    const followUp = {
      kind: "follow-up",
      expectedFollowUpAt: records[0]!.nextFollowUpAt,
    };
    await expect(
      service.recordMessage(first.requestId, followUp),
    ).rejects.toMatchObject({ code: "FOLLOW_UP_NOT_DUE" });
    now = new Date("2026-08-07T10:00:00.000Z");
    expect((await service.list()).every((record) => record.followUpDue)).toBe(
      true,
    );
    await service.recordMessage(first.requestId, followUp);
    await expect(
      service.recordMessage(first.requestId, followUp),
    ).rejects.toMatchObject({ code: "FOLLOW_UP_NOT_DUE" });
    expect(records[0]!.followUpNumber).toBe(1);
    await service.markReceivedForLine(first.orderId, first.orderLineId, true);
    expect(records[0]).toMatchObject({
      status: "RECEIVED",
      nextFollowUpAt: null,
      deliveryConfirmationPending: true,
    });
    await service.recordMessage(first.requestId, { kind: "delivery" });
    expect(records[0]!.deliveryConfirmationPending).toBe(false);
    expect(records).toHaveLength(2);
    expect(
      [...firstBatch, ...secondBatch].map((item) => item.requestId),
    ).toEqual(["REQ-2026-0001", "REQ-2026-0002"]);
    expect(statuses).toContain("ORD-2026-0002-L001");
  });
});

import { describe, expect, it } from "vitest";
import type { Sku } from "@kv-infra/shared";
import type { SupplierRecord } from "./supplier.repository.js";
import { SupplierService } from "./supplier.service.js";

const sku = (code: string, itemDescription: string): Sku => ({
  sku: code,
  itemDescription,
  unit: "pcs",
  quantityPerCarton: 0,
  weightPerCarton: 0,
  length: 0,
  breadth: 0,
  height: 0,
});

const setup = () => {
  const records: SupplierRecord[] = [
    {
      rowNumber: 2,
      sku: "KV-B0001",
      itemDescription: "Old item",
      name: "Backup",
      number: "9810555118",
      priority: 3,
    },
    {
      rowNumber: 3,
      sku: "KV-B0001",
      itemDescription: "Old item",
      name: "Primary",
      number: "9810555119",
      priority: 2,
    },
    {
      rowNumber: 4,
      sku: "KV-T0001",
      itemDescription: "Other item",
      name: "Primary",
      number: "+91 98105 55119",
      priority: 1,
    },
    {
      rowNumber: 5,
      sku: "KV-P0001",
      itemDescription: "Archived item",
      name: "Inactive",
      number: "9810555120",
      priority: 1,
    },
  ];
  const service = new SupplierService(
    {
      list: async () => records,
      append: async (supplier) => {
        records.push({ ...supplier, rowNumber: records.length + 2 });
      },
      update: async (row, supplier) => {
        records[row - 2] = { ...supplier, rowNumber: row };
      },
    },
    {
      list: async () => [
        sku("KV-B0001", "Current item"),
        sku("KV-T0001", "Other item"),
        sku("DELETED-KV-P0001", "Archived item"),
      ],
    },
  );
  return { service, records };
};

describe("SupplierService", () => {
  it("lists active assignments and deduplicates the receiving fallback", async () => {
    const { service } = setup();
    expect(await service.master()).toHaveLength(3);
    expect((await service.master())[0]).toMatchObject({
      itemDescription: "Current item",
    });
    expect((await service.all()).map((supplier) => supplier.name)).toEqual([
      "Primary",
      "Backup",
    ]);
  });

  it("makes new and edited assignments visible in priority order immediately", async () => {
    const { service, records } = setup();
    expect(
      (await service.forSku("KV-B0001")).map((supplier) => supplier.name),
    ).toEqual(["Primary", "Backup"]);
    const saved = await service.create({
      sku: "KV-B0001",
      name: "New",
      number: "9810555121",
      priority: 1,
    });
    expect(saved).toMatchObject({
      number: "919810555121",
      itemDescription: "Current item",
    });
    expect((await service.forSku("KV-B0001"))[0]?.name).toBe("New");
    await service.edit({
      sku: "KV-B0001",
      originalNumber: saved.number,
      name: "Renamed",
      number: "9810555122",
      priority: 4,
    });
    expect(
      (await service.forSku("KV-B0001")).map((supplier) => supplier.name),
    ).toEqual(["Primary", "Backup", "Renamed"]);
    expect(records).toHaveLength(5);
  });

  it("rejects inactive SKUs, duplicate phone assignments, and stale edits", async () => {
    const { service } = setup();
    const input = {
      sku: "KV-B0001",
      name: "Test",
      number: "+91 98105 55118",
      priority: 1,
    };
    await expect(
      service.create({ ...input, sku: "KV-P0001" }),
    ).rejects.toMatchObject({ code: "SUPPLIER_SKU_INACTIVE" });
    await expect(service.create(input)).rejects.toMatchObject({
      code: "SUPPLIER_EXISTS",
    });
    await expect(
      service.edit({ ...input, originalNumber: "9810555999" }),
    ).rejects.toMatchObject({ code: "SUPPLIER_ROW_CHANGED" });
  });
});

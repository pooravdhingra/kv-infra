import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  finishPackingRequestSchema,
  packagingSizeSchema,
} from "@kv-infra/shared";
import { env } from "../../config/env.js";
import type { GoogleSheetsClient } from "../sheets/google-sheets.client.js";
import { PackagingService } from "./packaging.service.js";

describe("packaging", () => {
  it("requires three dimensions for Carton and Box and two for Poly", () => {
    expect(
      packagingSizeSchema.safeParse({
        kind: "Poly",
        length: 4,
        breadth: 2,
        height: null,
      }).success,
    ).toBe(true);
    expect(
      packagingSizeSchema.safeParse({
        kind: "Poly",
        length: 4,
        breadth: 2,
        height: 1,
      }).success,
    ).toBe(false);
    for (const kind of ["Carton", "Box"]) {
      expect(
        packagingSizeSchema.safeParse({
          kind,
          length: 4,
          breadth: 2,
          height: null,
        }).success,
      ).toBe(false);
      expect(
        packagingSizeSchema.safeParse({
          kind,
          length: 4,
          breadth: 2,
          height: 1,
        }).success,
      ).toBe(true);
    }
  });

  it("defaults usage to blank and rejects duplicate sizes and fractional usage", () => {
    const materialId = randomUUID();
    const finish = { date: "2026-12-30" };
    const row = { materialId, quantity: 1 };
    expect(finishPackingRequestSchema.parse(finish).packagingUsage).toEqual([]);
    expect(
      finishPackingRequestSchema.safeParse({
        ...finish,
        packagingUsage: [row, row],
      }).success,
    ).toBe(false);
    expect(
      finishPackingRequestSchema.safeParse({
        ...finish,
        packagingUsage: [{ ...row, quantity: 1.2 }],
      }).success,
    ).toBe(false);
  });

  it("prepares auditable deductions without writing and rejects insufficient stock", async () => {
    const previous = env.MASTER_SPREADSHEET_ID;
    env.MASTER_SPREADSHEET_ID = "test";
    try {
      const materialId = randomUUID();
      const stock = [
        ["MATERIAL ID", "TYPE", "LENGTH", "BREADTH", "HEIGHT", "STOCK"],
        [materialId, "Poly", 4, 2, "", 5],
      ];
      const ledger = [
        [
          "OPERATION ID",
          "TIMESTAMP",
          "MATERIAL ID",
          "DELTA",
          "REASON",
          "PACKING ID",
        ],
      ];
      const batchUpdateRanges = vi.fn();
      const readRows = vi.fn().mockResolvedValue(stock);
      const service = new PackagingService({
        listSheets: async () => [
          { title: "PACKAGING INVENTORY" },
          { title: "PACKAGING MOVEMENTS" },
        ],
        readRows,
        readMultipleRows: async () => [stock, ledger],
        batchUpdateRanges,
      } as unknown as GoogleSheetsClient);
      expect(await service.prepareUsage([], "PACK-1")).toEqual([]);
      expect(readRows).not.toHaveBeenCalled();
      const writes = await service.prepareUsage(
        [{ materialId, quantity: 2 }],
        "PACK-1",
      );
      expect(writes[0]).toEqual({
        range: "'PACKAGING INVENTORY'!F2",
        values: [[3]],
      });
      expect(writes[1]?.values[0]?.slice(2)).toEqual([
        materialId,
        -2,
        "Packing usage",
        "PACK-1",
      ]);
      await expect(
        service.prepareUsage([{ materialId, quantity: 6 }], "PACK-1"),
      ).rejects.toThrow("5 in stock");
      expect(batchUpdateRanges).not.toHaveBeenCalled();
      const adjustment = {
        operationId: randomUUID(),
        delta: -2,
        reason: "Stock count",
      };
      await expect(
        service.adjust(materialId, adjustment),
      ).resolves.toMatchObject({ stock: 3 });
      stock[1]![5] = 3;
      ledger.push([
        adjustment.operationId,
        "2026-12-30",
        materialId,
        "-2",
        adjustment.reason,
        "",
      ]);
      await expect(
        service.adjust(materialId, adjustment),
      ).resolves.toMatchObject({ stock: 3 });
      expect(batchUpdateRanges).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 12; i++)
        ledger.push([
          randomUUID(),
          "2026-12-30T08:00:00.000Z",
          materialId,
          "1",
          `Remark ${i}`,
          "",
        ]);
      ledger.push([
        randomUUID(),
        "2026-12-30T08:01:00.000Z",
        randomUUID(),
        "1",
        "Other material",
        "",
      ]);
      const history = await service.history(materialId);
      expect(history.map(({ remarks }) => remarks)).toEqual(
        Array.from({ length: 10 }, (_, i) => `Remark ${11 - i}`),
      );
    } finally {
      env.MASTER_SPREADSHEET_ID = previous;
    }
  });
});

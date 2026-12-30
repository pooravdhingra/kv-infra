import type { SkuService } from "../sku/sku.service.js";
import {
  calculateInventoryTotals,
  inventoryItemSchema,
  manualInventoryAdjustmentSchema,
  skuCodeSchema,
  type InventoryItem,
} from "@kv-infra/shared";

import { AppError } from "../../lib/app-error.js";
import type {
  InventoryRepository,
  InventorySourceRecord,
} from "./inventory.repository.js";

const active = (record: InventorySourceRecord) =>
  !record.sku.startsWith("DELETED-");

export const toInventoryItem = (
  record: InventorySourceRecord,
): InventoryItem => {
  let totals: ReturnType<typeof calculateInventoryTotals>;
  try {
    totals = calculateInventoryTotals(
      record.quantityPerCarton,
      record.packedCartons,
      record.totalAssigned,
    );
  } catch {
    throw new AppError(
      409,
      "INVALID_INVENTORY_STATE",
      `TOTAL ASSIGNED exceeds packed stock for ${record.sku}`,
    );
  }
  const { rowNumber: _rowNumber, ...source } = record;
  return inventoryItemSchema.parse({ ...source, ...totals });
};

export class InventoryService {
  constructor(
    private readonly repository: InventoryRepository,
    private readonly skus?: Pick<SkuService, "list">,
  ) {}

  async list(): Promise<InventoryItem[]> {
    const [records, skus] = await Promise.all([
      this.repository.list(),
      this.skus?.list(),
    ]);
    const models = new Map(skus?.map((sku) => [sku.sku, sku]));
    return records.filter(active).map((record) => ({
      ...toInventoryItem(record),
      oem: models.get(record.sku)?.oem,
      model: models.get(record.sku)?.model,
    }));
  }

  async get(rawSku: string) {
    const sku = skuCodeSchema.parse(rawSku);
    const record = (await this.repository.list()).find(
      (item) => active(item) && item.sku === sku,
    );
    if (!record)
      throw new AppError(
        404,
        "INVENTORY_NOT_FOUND",
        `Inventory for ${sku} was not found`,
      );
    return this.withModel(toInventoryItem(record));
  }

  async adjust(input: unknown) {
    const adjustment = manualInventoryAdjustmentSchema.parse(input);
    const records = await this.repository.list();
    const record = records.find(
      (item) => active(item) && item.sku === adjustment.sku,
    );
    if (!record) {
      throw new AppError(
        404,
        "INVENTORY_NOT_FOUND",
        `Inventory for ${adjustment.sku} was not found`,
      );
    }

    const next: InventorySourceRecord = {
      ...record,
      unpackedQuantity: record.unpackedQuantity + adjustment.unpackedDelta,
      inPackingQuantity: record.inPackingQuantity + adjustment.inPackingDelta,
      packedCartons: record.packedCartons + adjustment.packedCartonsDelta,
      totalAssigned: record.totalAssigned + adjustment.totalAssignedDelta,
      defectiveShortQuantity:
        record.defectiveShortQuantity + adjustment.defectiveShortDelta,
      warehouseLocation:
        adjustment.warehouseLocation ?? record.warehouseLocation,
      notes: [
        record.notes,
        `[${new Date().toISOString()}] MANUAL ADJUSTMENT: ${adjustment.reason}`,
      ]
        .filter(Boolean)
        .join("\n"),
      lastUpdated: new Date().toISOString(),
    };

    const quantities = [
      next.unpackedQuantity,
      next.inPackingQuantity,
      next.packedCartons,
      next.totalAssigned,
      next.defectiveShortQuantity,
    ];
    if (quantities.some((value) => value < 0)) {
      throw new AppError(
        409,
        "NEGATIVE_INVENTORY",
        "A manual adjustment cannot make inventory negative",
      );
    }
    const item = toInventoryItem(next);
    const enriched = await this.withModel(item);
    await this.repository.update(next);
    return enriched;
  }

  private async withModel(item: InventoryItem) {
    const sku = (await this.skus?.list())?.find((sku) => sku.sku === item.sku);
    return { ...item, oem: sku?.oem, model: sku?.model };
  }
}

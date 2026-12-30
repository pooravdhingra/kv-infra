import { randomUUID } from "node:crypto";
import { packagingMovementSchema } from "@kv-infra/shared";
import {
  packagingSizeSchema,
  packagingMaterialSchema,
  packagingAdjustmentSchema,
  packagingLabel,
  type PackagingUsage,
} from "@kv-infra/shared";
import { Router } from "express";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/app-error.js";
import {
  assertExactHeaders,
  type GoogleSheetsClient,
} from "../sheets/google-sheets.client.js";

const inventory = "PACKAGING INVENTORY";
const ledger = "PACKAGING MOVEMENTS";
const inventoryHeaders = [
  "MATERIAL ID",
  "TYPE",
  "LENGTH",
  "BREADTH",
  "HEIGHT",
  "STOCK",
];
const ledgerHeaders = [
  "OPERATION ID",
  "TIMESTAMP",
  "MATERIAL ID",
  "DELTA",
  "REASON",
  "PACKING ID",
];
export type PackagingWrite = { range: string; values: unknown[][] };
const write = (tab: string, cell: string, row: unknown[]): PackagingWrite => ({
  range: `'${tab}'!${cell}`,
  values: [row],
});
const id = () => {
  if (!env.MASTER_SPREADSHEET_ID)
    throw new AppError(
      503,
      "GOOGLE_NOT_CONFIGURED",
      "MASTER_SPREADSHEET_ID is not configured",
    );
  return env.MASTER_SPREADSHEET_ID;
};

export class PackagingService {
  private tail: Promise<unknown> = Promise.resolve();
  private setup: Promise<void> | undefined;
  constructor(private readonly sheets: GoogleSheetsClient) {}

  exclusive<T>(action: () => Promise<T>): Promise<T> {
    const next = this.tail.then(action);
    this.tail = next.catch(() => undefined);
    return next;
  }

  private async initialize() {
    const book = id();
    const tabs = await this.sheets.listSheets(book);
    for (const [tab, headers] of [
      [inventory, inventoryHeaders],
      [ledger, ledgerHeaders],
    ] as const) {
      if (!tabs.some((sheet) => sheet.title === tab))
        await this.sheets.createOrderTab(book, tab);
      if (!(await this.sheets.readRows(book, tab)).length)
        await this.sheets.updateRange(book, `'${tab}'!A1`, [headers], "RAW");
    }
  }

  private async rows() {
    this.setup ??= this.initialize().finally(() => {
      this.setup = undefined;
    });
    await this.setup;
    const [stockRows = [], log = []] = await this.sheets.readMultipleRows(
      id(),
      [inventory, ledger],
    );
    assertExactHeaders(stockRows[0] ?? [], inventoryHeaders, inventory);
    assertExactHeaders(log[0] ?? [], ledgerHeaders, ledger);
    const materials = stockRows.slice(1).flatMap((row, index) => {
      if (!row.some((cell) => String(cell ?? "").trim())) return [];
      const material = packagingMaterialSchema.safeParse({
        id: row[0],
        kind: row[1],
        length: Number(row[2]),
        breadth: Number(row[3]),
        height: String(row[4] ?? "").trim() ? Number(row[4]) : null,
        stock: Number(row[5] ?? NaN),
      });
      if (!material.success)
        throw new AppError(
          409,
          "INVALID_PACKAGING_ROW",
          `Invalid packaging material on row ${index + 2}`,
        );
      return [{ material: material.data, rowNumber: index + 2 }];
    });
    if (
      new Set(materials.map(({ material }) => material.id)).size !==
      materials.length
    )
      throw new AppError(
        409,
        "INVALID_PACKAGING_ROW",
        "Duplicate packaging material IDs",
      );
    return { materials, log };
  }

  async list() {
    return (await this.rows()).materials.map(({ material }) => material);
  }

  async history(materialId: string) {
    const { materials, log } = await this.rows();
    if (!materials.some(({ material }) => material.id === materialId))
      throw new AppError(
        404,
        "PACKAGING_NOT_FOUND",
        "Packaging size was not found",
      );
    return log
      .slice(1)
      .reverse()
      .filter((row) => row[2] === materialId)
      .slice(0, 10)
      .map((row) =>
        packagingMovementSchema.parse({
          id: row[0],
          timestamp: row[1],
          delta: Number(row[3]),
          remarks: String(row[4] ?? ""),
          packingId: String(row[5] ?? "") || null,
        }),
      );
  }

  async create(input: unknown) {
    const size = packagingSizeSchema.parse(input);
    return this.exclusive(async () => {
      if (
        (await this.list()).some(
          (material) => packagingLabel(size) === packagingLabel(material),
        )
      )
        throw new AppError(
          409,
          "DUPLICATE_PACKAGING_SIZE",
          "That packaging size already exists",
        );
      const material = { ...size, id: randomUUID(), stock: 0 };
      await this.sheets.appendRow(
        id(),
        inventory,
        [
          material.id,
          size.kind,
          size.length,
          size.breadth,
          size.height ?? "",
          0,
        ],
        "RAW",
      );
      return material;
    });
  }

  async adjust(materialId: string, input: unknown) {
    const adjustment = packagingAdjustmentSchema.parse(input);
    return this.exclusive(async () => {
      const rows = await this.rows();
      const entry = rows.materials.find(
        ({ material }) => material.id === materialId,
      );
      if (!entry)
        throw new AppError(
          404,
          "PACKAGING_NOT_FOUND",
          "Packaging size was not found",
        );
      const existing = rows.log.find(
        (row) => row[0] === adjustment.operationId,
      );
      if (existing) {
        if (
          existing[2] !== materialId ||
          Number(existing[3]) !== adjustment.delta ||
          existing[4] !== adjustment.reason
        )
          throw new AppError(
            409,
            "PACKAGING_OPERATION_CONFLICT",
            "That adjustment ID has already been used",
          );
        return entry.material;
      }
      const stock = this.nextStock(
        entry.material.stock,
        adjustment.delta,
        packagingLabel(entry.material),
      );
      await this.sheets.batchUpdateRanges(
        id(),
        [
          write(inventory, `F${entry.rowNumber}`, [stock]),
          write(ledger, `A${rows.log.length + 1}`, [
            adjustment.operationId,
            new Date().toISOString(),
            materialId,
            adjustment.delta,
            adjustment.reason,
            "",
          ]),
        ],
        "RAW",
      );
      return { ...entry.material, stock };
    });
  }

  private nextStock(stock: number, delta: number, label: string) {
    const next = stock + delta;
    if (next < 0 || next > 1_000_000_000)
      throw new AppError(
        409,
        "INVALID_PACKAGING_STOCK",
        `${label}: ${stock} in stock. Cannot apply a change of ${delta}.`,
      );
    return next;
  }

  // Caller must hold exclusive() through the packing commit.
  async prepareUsage(
    usage: PackagingUsage,
    packingId: string,
  ): Promise<PackagingWrite[]> {
    if (!usage.length) return [];
    const rows = await this.rows();
    const timestamp = new Date().toISOString();
    return usage.flatMap(({ materialId, quantity }, index) => {
      const entry = rows.materials.find(
        ({ material }) => material.id === materialId,
      );
      if (!entry)
        throw new AppError(
          404,
          "PACKAGING_NOT_FOUND",
          "Packaging size was not found",
        );
      const stock = this.nextStock(
        entry.material.stock,
        -quantity,
        packagingLabel(entry.material),
      );
      return [
        write(inventory, `F${entry.rowNumber}`, [stock]),
        write(ledger, `A${rows.log.length + 1 + index}`, [
          randomUUID(),
          timestamp,
          materialId,
          -quantity,
          "Packing usage",
          packingId,
        ]),
      ];
    });
  }
}

export const createPackagingRouter = (service: PackagingService) => {
  const router = Router();
  router.get("/", async (_request, response) =>
    response.json({ data: await service.list() }),
  );
  router.post("/", async (request, response) =>
    response.status(201).json({ data: await service.create(request.body) }),
  );
  router.post("/:id/adjust", async (request, response) =>
    response.json({
      data: await service.adjust(request.params.id, request.body),
    }),
  );
  router.get("/:id/history", async (request, response) =>
    response.json({ data: await service.history(request.params.id) }),
  );
  return router;
};

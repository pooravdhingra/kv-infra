import {
  createSkuRequestSchema,
  skuSchema,
  skuModelSchema,
  updateSkuRequestSchema,
  type Sku,
  type SkuOem,
  type SkuModel,
} from "@kv-infra/shared";

import { AppError } from "../../lib/app-error.js";
import {
  inferSkuOem,
  type SkuRecord,
  type SkuRepository,
} from "./sku.repository.js";

const withoutRow = ({ rowNumber: _rowNumber, ...sku }: SkuRecord): Sku => sku;

const modelKey = (model: string) => model.trim().toLowerCase();

const OEM_PREFIX: Record<SkuOem, string> = {
  Bajaj: "B",
  TVS: "T",
  Piaggio: "P",
  Other: "X",
};

export const generateNextSkuCode = (
  skus: Array<Pick<Sku, "sku">>,
  oem: SkuOem,
) => {
  const prefix = OEM_PREFIX[oem];
  const pattern = new RegExp(`^(?:DELETED-)?KV-${prefix}(\\d{4,})$`);
  const highestSequence = skus.reduce((highest, item) => {
    const match = pattern.exec(item.sku);
    if (!match) return highest;
    const sequence = Number(match[1]);
    return Number.isSafeInteger(sequence)
      ? Math.max(highest, sequence)
      : highest;
  }, 0);

  return `KV-${prefix}${String(highestSequence + 1).padStart(4, "0")}`;
};

export class SkuService {
  private creationQueue: Promise<void> = Promise.resolve();

  constructor(private readonly repository: SkuRepository) {}

  async listModels() {
    return (await this.repository.listModels()).sort(
      (a, b) =>
        a.oem.localeCompare(b.oem) ||
        a.model.localeCompare(b.model, undefined, { numeric: true }),
    );
  }

  addModel(input: unknown) {
    return this.enqueue(async () => {
      const entry = skuModelSchema.parse(input);
      if (
        (await this.repository.listModels()).some(
          (item) =>
            item.oem === entry.oem &&
            modelKey(item.model) === modelKey(entry.model),
        )
      )
        throw new AppError(
          409,
          "SKU_MODEL_EXISTS",
          "This model already exists for the selected OEM",
        );
      await this.repository.appendModel(entry);
      return entry;
    });
  }

  private async validateModel(oem: SkuOem, model: string): Promise<SkuModel> {
    const entry = (await this.repository.listModels()).find(
      (item) => item.oem === oem && modelKey(item.model) === modelKey(model),
    );
    if (!entry)
      throw new AppError(
        409,
        "INVALID_SKU_MODEL",
        "Choose a model that belongs to the SKU's OEM",
      );
    return entry;
  }

  async list() {
    return (await this.repository.listSkus())
      .filter((sku) => !sku.sku.startsWith("DELETED-"))
      .map(withoutRow);
  }

  async get(rawSku: string) {
    const skuCode = skuSchema.shape.sku.parse(rawSku);
    const found = (await this.repository.listSkus()).find(
      (item) => item.sku === skuCode,
    );
    if (!found)
      throw new AppError(404, "SKU_NOT_FOUND", `SKU ${skuCode} was not found`);
    return withoutRow(found);
  }

  create(input: unknown) {
    return this.enqueue(() => this.createOnce(input));
  }

  private enqueue<T>(task: () => Promise<T>) {
    const operation = this.creationQueue.then(task);
    this.creationQueue = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  private async createOnce(input: unknown) {
    const { oem, model, ...details } = createSkuRequestSchema.parse(input);
    const validated = await this.validateModel(oem, model);
    const [skus, inventory] = await Promise.all([
      this.repository.listSkus(),
      this.repository.listInventory(),
    ]);
    const sku = {
      sku: generateNextSkuCode(skus, oem),
      ...details,
      ...validated,
      itemDescription: details.itemDescription.toUpperCase(),
    };

    await this.repository.appendSku(sku, oem);
    await this.repository.appendInventory(sku, inventory.length + 2);

    return sku;
  }

  async update(rawSku: string, input: unknown) {
    const skuCode = skuSchema.shape.sku.parse(rawSku);
    const updates = updateSkuRequestSchema.parse(input);
    const [skus, inventory] = await Promise.all([
      this.repository.listSkus(),
      this.repository.listInventory(),
    ]);
    const existing = skus.find((item) => item.sku === skuCode);
    if (!existing)
      throw new AppError(404, "SKU_NOT_FOUND", `SKU ${skuCode} was not found`);

    const oem = existing.oem ?? inferSkuOem(skuCode);
    const model =
      updates.model === undefined
        ? existing.model
        : (await this.validateModel(oem, updates.model)).model;
    const sku: Sku = {
      ...withoutRow(existing),
      ...updates,
      sku: skuCode,
      oem,
      ...(model === undefined ? {} : { model }),
      itemDescription: updates.itemDescription.toUpperCase(),
    };
    await this.repository.updateSku(existing.rowNumber, sku, oem);
    const inventoryRecord = inventory.find((item) => item.sku === skuCode);
    if (inventoryRecord) {
      await this.repository.updateInventoryIdentity(
        inventoryRecord.rowNumber,
        sku,
      );
    } else {
      await this.repository.appendInventory(sku, inventory.length + 2);
    }
    return sku;
  }

  async delete(rawSku: string) {
    const skuCode = skuSchema.shape.sku.parse(rawSku);
    const [skus, inventory] = await Promise.all([
      this.repository.listSkus(),
      this.repository.listInventory(),
    ]);
    const existing = skus.find((item) => item.sku === skuCode);
    if (!existing)
      throw new AppError(404, "SKU_NOT_FOUND", `SKU ${skuCode} was not found`);

    const inventoryRecord = inventory.find((item) => item.sku === skuCode);
    await this.repository.archiveSku(
      existing.rowNumber,
      inventoryRecord?.rowNumber,
      withoutRow(existing),
      existing.oem,
    );
    return { sku: skuCode };
  }
}

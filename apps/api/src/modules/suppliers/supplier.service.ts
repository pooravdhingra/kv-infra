import {
  editSupplierSchema,
  normalizeContact,
  skuCodeSchema,
  writeSupplierSchema,
  type Supplier,
} from "@kv-infra/shared";
import { env } from "../../config/env.js";
import { AppError } from "../../lib/app-error.js";
import type { SkuService } from "../sku/sku.service.js";
import type { SupplierRepository } from "./supplier.repository.js";

const sortPriority = (left: Supplier, right: Supplier) =>
  left.priority - right.priority || left.name.localeCompare(right.name);

export class SupplierService {
  private writes: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly repository: SupplierRepository,
    private readonly skus: Pick<SkuService, "list">,
  ) {}

  async master() {
    const [suppliers, skus] = await Promise.all([
      this.repository.list(),
      this.skus.list(),
    ]);
    const active = new Map(skus.map((sku) => [sku.sku, sku.itemDescription]));
    return suppliers
      .flatMap(({ rowNumber: _rowNumber, ...supplier }) => {
        const itemDescription = active.get(supplier.sku);
        return itemDescription === undefined
          ? []
          : [{ ...supplier, itemDescription }];
      })
      .sort((a, b) => a.sku.localeCompare(b.sku) || sortPriority(a, b));
  }

  async all() {
    const unique = new Map<string, Supplier>();
    for (const supplier of await this.master()) {
      const key = normalizeContact(
        supplier.number,
        env.WHATSAPP_DEFAULT_COUNTRY_CODE,
      );
      const current = unique.get(key);
      if (!current || supplier.priority < current.priority)
        unique.set(key, supplier);
    }
    return [...unique.values()].sort(sortPriority);
  }

  async forSku(rawSku: string) {
    const sku = skuCodeSchema.parse(rawSku);
    return (await this.repository.list())
      .filter((supplier) => supplier.sku === sku)
      .map(({ rowNumber: _rowNumber, ...supplier }) => supplier)
      .sort(sortPriority);
  }

  create(input: unknown) {
    return this.enqueue(() => this.save(writeSupplierSchema.parse(input)));
  }

  edit(input: unknown) {
    return this.enqueue(() => {
      const { originalNumber, ...inputFields } =
        editSupplierSchema.parse(input);
      return this.save(inputFields, originalNumber);
    });
  }

  private enqueue(write: () => Promise<Supplier>) {
    const result = this.writes.then(write);
    this.writes = result.catch(() => {});
    return result;
  }

  private async save(
    input: ReturnType<typeof writeSupplierSchema.parse>,
    originalNumber?: string,
  ) {
    const [skus, records] = await Promise.all([
      this.skus.list(),
      this.repository.list(),
    ]);
    const sku = skus.find((item) => item.sku === input.sku);
    if (!sku || sku.sku.startsWith("DELETED-"))
      throw new AppError(
        409,
        "SUPPLIER_SKU_INACTIVE",
        "Choose an active SKU from Packing Master",
      );
    const normalized = (number: string) =>
      normalizeContact(number, env.WHATSAPP_DEFAULT_COUNTRY_CODE);
    const number = normalized(input.number);
    if (!/^[1-9]\d{6,14}$/.test(number))
      throw new AppError(
        409,
        "INVALID_SUPPLIER_NUMBER",
        "Enter a valid phone number",
      );
    const matches = records.filter((record) => record.sku === sku.sku);
    const original =
      originalNumber === undefined
        ? []
        : matches.filter((record) => record.number === originalNumber);
    if (originalNumber !== undefined && original.length !== 1)
      throw new AppError(
        409,
        "SUPPLIER_ROW_CHANGED",
        "The original supplier row changed or is ambiguous. Reload Supplier Master.",
      );
    const existing = original[0];
    if (
      matches.some(
        (record) =>
          record.rowNumber !== existing?.rowNumber &&
          normalized(record.number) === number,
      )
    )
      throw new AppError(
        409,
        "SUPPLIER_EXISTS",
        "This phone number is already assigned to the SKU",
      );
    const supplier = { ...input, number, itemDescription: sku.itemDescription };
    if (existing) await this.repository.update(existing.rowNumber, supplier);
    else await this.repository.append(supplier);
    return supplier;
  }
}

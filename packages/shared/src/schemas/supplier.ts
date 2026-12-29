import { z } from "zod";

import { skuCodeSchema } from "./sku.js";

export const supplierSchema = z.object({
  sku: skuCodeSchema,
  itemDescription: z.string(),
  name: z.string().min(1),
  number: z.string().min(1),
  priority: z.number().positive(),
});

export const writeSupplierSchema = z.object({
  sku: skuCodeSchema,
  name: z.string().trim().min(1).max(150),
  number: z
    .string()
    .trim()
    .min(5)
    .max(30)
    .regex(/^[+\d\s().-]+$/),
  priority: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});
export const editSupplierSchema = writeSupplierSchema.extend({
  originalNumber: z.string().trim().min(1),
});
export type WriteSupplier = z.input<typeof writeSupplierSchema>;
export type EditSupplier = z.input<typeof editSupplierSchema>;
export const supplierResponseSchema = z.object({ data: supplierSchema });

export const supplierListResponseSchema = z.object({
  data: z.array(supplierSchema),
});

export type Supplier = z.infer<typeof supplierSchema>;

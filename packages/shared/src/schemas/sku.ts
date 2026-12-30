import { z } from "zod";

// Stored legacy units remain readable, while new SKUs use the focused form list.
export const skuUnits = ["pcs", "kg", "roll", "meter", "set", "kit"] as const;
export const skuCreationUnits = ["pcs", "set", "kit"] as const;
export const skuOems = ["Bajaj", "TVS", "Piaggio", "Other"] as const;

const modelNameSchema = z.string().trim().min(1).max(100);
export const skuModelSchema = z.object({
  oem: z.enum(skuOems),
  model: modelNameSchema,
});
export const skuModelResponseSchema = z.object({ data: skuModelSchema });
export const skuModelListResponseSchema = z.object({
  data: z.array(skuModelSchema),
});
export type SkuModel = z.infer<typeof skuModelSchema>;

export const skuCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .transform((value) => value.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9._-]+$/, "Use letters, numbers, ., _ or -"));

export const skuSchema = z.object({
  sku: skuCodeSchema,
  oem: z.enum(skuOems).optional(),
  model: modelNameSchema.optional(),
  itemDescription: z.string().trim().min(1).max(200),
  quantityPerCarton: z.number().nonnegative(),
  unit: z.enum(skuUnits),
  weightPerCarton: z.number().nonnegative(),
  length: z.number().nonnegative(),
  breadth: z.number().nonnegative(),
  height: z.number().nonnegative(),
});

export const createSkuRequestSchema = skuSchema.omit({ sku: true }).extend({
  oem: z.enum(skuOems),
  model: modelNameSchema,
  quantityPerCarton: z.number().nonnegative().default(0),
  unit: z.enum(skuCreationUnits).default("pcs"),
  weightPerCarton: z.number().nonnegative().default(0),
  length: z.number().nonnegative().default(0),
  breadth: z.number().nonnegative().default(0),
  height: z.number().nonnegative().default(0),
});
export const updateSkuRequestSchema = skuSchema.omit({ sku: true, oem: true });

export const skuResponseSchema = z.object({ data: skuSchema });
export const skuListResponseSchema = z.object({ data: z.array(skuSchema) });

export type Sku = z.infer<typeof skuSchema>;
export type SkuOem = (typeof skuOems)[number];
export type CreateSkuRequest = z.input<typeof createSkuRequestSchema>;
export type UpdateSkuRequest = z.input<typeof updateSkuRequestSchema>;

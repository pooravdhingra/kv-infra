import { z } from "zod";

export const packagingKinds = ["Carton", "Box", "Poly"] as const;
export const packagingMovementSchema = z.object({
  id: z.string().uuid(),
  timestamp: z.string().datetime({ offset: true }),
  delta: z.number().int(),
  remarks: z.string(),
  packingId: z.string().nullable(),
});
export type PackagingMovement = z.infer<typeof packagingMovementSchema>;
const dim = z.number().positive().max(10000);
const units = z.number().int().nonnegative().max(1_000_000_000);
const size = {
  length: dim,
  breadth: dim,
};
export const packagingSizeSchema = z.discriminatedUnion("kind", [
  z.object({ ...size, kind: z.literal("Carton"), height: dim }),
  z.object({ ...size, kind: z.literal("Box"), height: dim }),
  z.object({ ...size, kind: z.literal("Poly"), height: z.null() }),
]);
export const packagingMaterialSchema = packagingSizeSchema.and(
  z.object({ id: z.string().uuid(), stock: units }),
);
export const packagingAdjustmentSchema = z.object({
  delta: z
    .number()
    .int()
    .min(-1_000_000_000)
    .max(1_000_000_000)
    .refine((n) => n !== 0),
  reason: z.string().trim().min(1).max(300),
  operationId: z.string().uuid(),
});
export const packagingUsageSchema = z
  .array(
    z.object({
      materialId: z.string().uuid(),
      quantity: units.positive(),
    }),
  )
  .max(50)
  .refine(
    (rows) => new Set(rows.map((row) => row.materialId)).size === rows.length,
    "Select each packaging size only once",
  );
export type PackagingSize = z.infer<typeof packagingSizeSchema>;
export type PackagingMaterial = z.infer<typeof packagingMaterialSchema>;
export type PackagingUsage = z.infer<typeof packagingUsageSchema>;
export type PackagingAdjustment = z.infer<typeof packagingAdjustmentSchema>;
export const packagingLabel = (item: PackagingSize) =>
  `${item.kind} · ${[item.length, item.breadth, item.height].filter((value) => value !== null).join(" × ")} in`;

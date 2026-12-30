import { z } from "zod";

import { skuCodeSchema, skuUnits } from "./sku.js";

export const supplierRequestStatuses = [
  "SENT",
  "DRAFT",
  "CONFIRMED",
  "RECEIVED",
  "UNLINKED",
] as const;

export const supplierRequestSchema = z.object({
  requestId: z.string(),
  orderId: z.string(),
  customerName: z.string(),
  model: z.string().optional(),
  orderLineId: z.string(),
  sku: skuCodeSchema,
  itemDescription: z.string(),
  unit: z.enum(skuUnits),
  requiredQuantity: z.number().nonnegative(),
  availableQuantity: z.number().nonnegative(),
  shortfallQuantity: z.number().positive(),
  selectedSupplier: z.string(),
  supplierNumber: z.string(),
  supplierPriority: z.number().int().positive(),
  lastMessageAt: z.string().datetime().nullable(),
  nextFollowUpAt: z.string().datetime().nullable(),
  status: z.enum(supplierRequestStatuses),
  followUpEnabled: z.boolean(),
  notes: z.string(),
  messageGroupId: z.string().min(1),
  messageBody: z.string().min(1),
  deliveryConfirmationPending: z.boolean(),
  orderPending: z.boolean(),
  followUpDue: z.boolean(),
  followUpNumber: z.number().int().nonnegative(),
});

export const createSupplierRequestSchema = z.object({
  orderId: z.string().trim().min(1),
  orderLineId: z.string().trim().min(1),
  supplierNumber: z.string().trim().min(5).max(30),
  quantity: z.number().positive().max(1_000_000_000),
  messageBody: z.string().trim().min(1).max(4000).optional(),
  followUpEnabled: z.boolean().default(true),
  notes: z.string().trim().max(1000).default(""),
});

export const bulkCreateSupplierRequestsSchema = z.object({
  requests: z.array(createSupplierRequestSchema).min(1).max(200),
});

export const updateSupplierRequestNotesSchema = z.object({
  notes: z.string().trim().max(1000).default(""),
});

export const recordSupplierMessageSchema = z.object({
  kind: z.enum(["initial", "follow-up", "delivery"]),
  expectedRequestIds: z.array(z.string().min(1)).min(1).optional(),
  expectedFollowUpAt: z.string().datetime().optional(),
});
export type RecordSupplierMessage = z.input<typeof recordSupplierMessageSchema>;

export const supplierRequestResponseSchema = z.object({
  data: supplierRequestSchema,
});
export const supplierRequestListResponseSchema = z.object({
  data: z.array(supplierRequestSchema),
});

export type SupplierRequest = z.infer<typeof supplierRequestSchema>;
export type CreateSupplierRequest = z.input<typeof createSupplierRequestSchema>;
export type BulkCreateSupplierRequests = z.input<
  typeof bulkCreateSupplierRequestsSchema
>;

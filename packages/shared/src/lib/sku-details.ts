export const skuPackingNumericFields = [
  "quantityPerCarton",
  "weightPerCarton",
  "length",
  "breadth",
  "height",
] as const;

export type SkuPackingNumericField = (typeof skuPackingNumericFields)[number];

export type SkuPackingDetails = Record<SkuPackingNumericField, number>;

export const missingSkuPackingFields = (sku: SkuPackingDetails) =>
  skuPackingNumericFields.filter((field) => sku[field] <= 0);

export const hasMissingSkuPackingDetails = (sku: SkuPackingDetails) =>
  missingSkuPackingFields(sku).length > 0;

export const skuItemLabel = ({
  sku,
  itemDescription,
  model,
}: {
  sku: string;
  itemDescription: string;
  model?: string | undefined;
}) => [sku, itemDescription, model].filter(Boolean).join(" · ");

export const orderLabel = ({
  orderId,
  customerName,
}: {
  orderId: string;
  customerName?: string | undefined;
}) => [customerName, orderId].filter(Boolean).join(" · ");

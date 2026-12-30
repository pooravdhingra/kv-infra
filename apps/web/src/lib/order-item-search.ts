export const matchesOrderItem = (
  item: {
    sku: string;
    itemDescription: string;
    oem?: string | undefined;
    model?: string | undefined;
  },
  query: string,
) => {
  const searchable = [item.sku, item.itemDescription, item.oem, item.model]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((word) => searchable.includes(word));
};

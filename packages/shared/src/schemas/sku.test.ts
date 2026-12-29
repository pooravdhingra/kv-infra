import { describe, expect, it } from "vitest";

import { createSkuRequestSchema } from "./sku.js";

describe("createSkuRequestSchema", () => {
  it.each(["pcs", "set", "kit"] as const)(
    "accepts the %s creation unit",
    (unit) => {
      expect(
        createSkuRequestSchema.parse({
          oem: "Bajaj",
          model: "Pulsar",
          itemDescription: "Test item",
          unit,
        }).unit,
      ).toBe(unit);
    },
  );

  it("requires a model for new SKUs", () => {
    expect(
      createSkuRequestSchema.safeParse({
        oem: "Bajaj",
        itemDescription: "Test item",
      }).success,
    ).toBe(false);
  });

  it("rejects legacy units for new SKUs", () => {
    expect(() =>
      createSkuRequestSchema.parse({
        oem: "Bajaj",
        model: "Pulsar",
        itemDescription: "Test item",
        unit: "kg",
      }),
    ).toThrow();
  });
});

import { Router } from "express";

import type { SupplierService } from "./supplier.service.js";

export const createSupplierRouter = (service: SupplierService) => {
  const router = Router();
  router.get("/", async (_request, response) => {
    response.json({ data: await service.all() });
  });
  router.get("/master", async (_request, response) => {
    response.json({ data: await service.master() });
  });
  router.post("/master", async (request, response) => {
    response.status(201).json({ data: await service.create(request.body) });
  });
  router.put("/master", async (request, response) => {
    response.json({ data: await service.edit(request.body) });
  });
  router.get("/:sku", async (request, response) => {
    response.json({ data: await service.forSku(String(request.params.sku)) });
  });
  return router;
};

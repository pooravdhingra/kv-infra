import {
  packagingKinds,
  packagingLabel,
  packagingSizeSchema,
  type PackagingMaterial,
} from "@kv-infra/shared";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  adjustPackaging,
  apiErrorMessage,
  createPackaging,
  listPackaging,
} from "../api/client";

export const PackagingMaterialsPage = () => {
  const [rows, setRows] = useState<PackagingMaterial[]>([]);
  const [kind, setKind] = useState<(typeof packagingKinds)[number]>("Carton");
  const [selected, setSelected] = useState<PackagingMaterial | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const retry = useRef<{ payload: string; operationId: string } | null>(null);
  useEffect(() => {
    void listPackaging()
      .then(setRows)
      .catch((err) => setError(apiErrorMessage(err)))
      .finally(() => setLoading(false));
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const add = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      const size = packagingSizeSchema.parse({
        kind,
        length: Number(data.get("length")),
        breadth: Number(data.get("breadth")),
        height: kind === "Poly" ? null : Number(data.get("height")),
      });
      const saved = await createPackaging(size);
      setRows((current) => [...current, saved]);
      form.reset();
      setNotice(`${packagingLabel(saved)} added with zero stock.`);
    });
  };
  const adjust = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const data = new FormData(event.currentTarget);
    void run(async () => {
      const delta =
        Number(data.get("quantity")) *
        (data.get("direction") === "decrease" ? -1 : 1);
      const reason = String(data.get("reason") ?? "").trim();
      const payload = JSON.stringify([selected.id, delta, reason]);
      if (retry.current?.payload !== payload)
        retry.current = { payload, operationId: crypto.randomUUID() };
      const saved = await adjustPackaging(selected.id, {
        delta,
        reason,
        operationId: retry.current.operationId,
      });
      retry.current = null;
      setRows((current) =>
        current.map((item) => (item.id === saved.id ? saved : item)),
      );
      setSelected(null);
      setNotice(`${packagingLabel(saved)} now has ${saved.stock} in stock.`);
    });
  };
  return (
    <section className="page-panel">
      <h1>Packaging Materials</h1>
      <p>
        Track cartons, boxes, and poly separately from SKU inventory. Dimensions
        are in inches and stock is counted in pieces.
      </p>
      {error && (
        <div className="notice error-notice" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      <form className="form-grid" onSubmit={add}>
        <h2>Add a packaging size</h2>
        <label>
          Material type
          <select
            value={kind}
            onChange={(event) =>
              setKind(
                packagingKinds.find((value) => value === event.target.value) ??
                  "Carton",
              )
            }
          >
            {packagingKinds.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        {["Length", "Breadth", ...(kind === "Poly" ? [] : ["Height"])].map(
          (field) => (
            <label key={field}>
              {field} (in)
              <input
                required
                name={field.toLowerCase()}
                type="number"
                min="0"
                max="10000"
                step="any"
              />
            </label>
          ),
        )}
        <button className="primary-button" disabled={busy || loading}>
          Add size
        </button>
      </form>
      <h2>Stock on hand</h2>
      {loading ? (
        <p>Loading packaging inventory…</p>
      ) : rows.length === 0 ? (
        <p>No packaging sizes yet.</p>
      ) : (
        <div className="table-scroll">
          <table aria-label="Packaging stock">
            <thead>
              <tr>
                <th>Material and dimensions</th>
                <th>Stock (pcs)</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((item) => (
                <tr key={item.id}>
                  <td>{packagingLabel(item)}</td>
                  <td>{item.stock}</td>
                  <td>
                    <button
                      type="button"
                      className="secondary-button"
                      disabled={busy}
                      onClick={() => setSelected(item)}
                    >
                      Adjust stock
                      <span className="sr-only">
                        {" "}
                        for {packagingLabel(item)}
                      </span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <form className="form-grid" key={selected.id} onSubmit={adjust}>
          <h2>Adjust {packagingLabel(selected)}</h2>
          <label>
            Direction
            <select name="direction">
              <option value="increase">Increase stock</option>
              <option value="decrease">Decrease stock</option>
            </select>
          </label>
          <label>
            Quantity (pcs)
            <input
              type="number"
              min="1"
              max="1000000000"
              step="1"
              name="quantity"
              required
            />
          </label>
          <label>
            Reason
            <input
              name="reason"
              required
              maxLength={300}
              placeholder="e.g. Received or used"
            />
          </label>
          <button className="primary-button" disabled={busy}>
            Save adjustment
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={busy}
            onClick={() => setSelected(null)}
          >
            Cancel
          </button>
        </form>
      )}
    </section>
  );
};

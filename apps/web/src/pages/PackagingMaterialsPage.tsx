import {
  packagingKinds,
  packagingLabel,
  packagingSizeSchema,
  type PackagingMaterial,
  type PackagingMovement,
} from "@kv-infra/shared";
import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import {
  adjustPackaging,
  apiErrorMessage,
  createPackaging,
  listPackaging,
  listPackagingHistory,
} from "../api/client";

export const PackagingMaterialsPage = () => {
  const [rows, setRows] = useState<PackagingMaterial[]>([]);
  const [kind, setKind] = useState<(typeof packagingKinds)[number]>("Carton");
  const [selected, setSelected] = useState<PackagingMaterial | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [history, setHistory] = useState<PackagingMovement[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  useEffect(() => {
    if (!historyId) return;
    let current = true;
    void listPackagingHistory(historyId)
      .then((items) => {
        if (current) setHistory(items);
      })
      .catch((err) => {
        if (current) setHistoryError(apiErrorMessage(err));
      });
    return () => {
      current = false;
    };
  }, [historyId]);
  const [adding, setAdding] = useState(false);
  const editor = useRef<HTMLElement | HTMLFormElement>(null);
  useEffect(() => {
    if (adding || selected) editor.current?.focus();
  }, [adding, selected]);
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
      setAdding(false);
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
    <section className="page-panel packaging-page">
      <header className="page-title-row">
        <div>
          <span className="eyebrow">Inventory</span>
          <h1>Packaging Materials</h1>
          <p className="lead">Manage carton, box, and poly stock by size.</p>
        </div>
        <button
          type="button"
          className="primary-button"
          aria-expanded={adding}
          disabled={busy || loading}
          onClick={() => {
            setSelected(null);
            setHistoryId(null);
            setAdding(!adding);
          }}
        >
          {adding ? "Close add form" : "+ Add packaging size"}
        </button>
      </header>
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
      {adding && (
        <section
          ref={(node) => {
            editor.current = node;
          }}
          tabIndex={-1}
          className="packaging-card packaging-editor"
        >
          {adding && (
            <form className="sku-form" onSubmit={add}>
              <div className="section-heading">
                <h2>Add a packaging size</h2>
              </div>
              <label>
                Material type
                <select
                  value={kind}
                  onChange={(event) =>
                    setKind(
                      packagingKinds.find(
                        (value) => value === event.target.value,
                      ) ?? "Carton",
                    )
                  }
                >
                  {packagingKinds.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <div className="packaging-dimensions">
                {[
                  "Length",
                  "Breadth",
                  ...(kind === "Poly" ? [] : ["Height"]),
                ].map((field) => (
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
                ))}
              </div>
              <button className="primary-button" disabled={busy || loading}>
                Add size
              </button>
            </form>
          )}
        </section>
      )}
      <div className="section-heading">
        <h2>Stock on hand</h2>
        <span>Dimensions in inches · stock in pieces</span>
      </div>
      {loading ? (
        <p>Loading packaging inventory…</p>
      ) : rows.length === 0 ? (
        <p>No packaging sizes yet.</p>
      ) : (
        <div className="packaging-card packaging-table">
          <table aria-label="Packaging stock">
            <thead>
              <tr>
                <th>Material and dimensions</th>
                <th>Stock (pcs)</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {[...rows]
                .sort(
                  (a, b) =>
                    packagingKinds.indexOf(a.kind) -
                      packagingKinds.indexOf(b.kind) ||
                    a.length - b.length ||
                    a.breadth - b.breadth ||
                    (a.height ?? 0) - (b.height ?? 0),
                )
                .map((item) => (
                  <Fragment key={item.id}>
                    <tr>
                      <th scope="row">{packagingLabel(item)}</th>
                      <td>
                        <strong>{item.stock.toLocaleString()}</strong>
                      </td>
                      <td>
                        <div className="packaging-row-actions">
                          <button
                            type="button"
                            className="secondary-button"
                            aria-expanded={selected?.id === item.id}
                            aria-label={`Adjust stock for ${packagingLabel(item)}`}
                            disabled={busy}
                            onClick={() => {
                              setAdding(false);
                              setHistoryId(null);
                              setSelected(
                                selected?.id === item.id ? null : item,
                              );
                            }}
                          >
                            Adjust stock
                          </button>
                          <button
                            type="button"
                            className="secondary-button"
                            aria-label={`View history for ${packagingLabel(item)}`}
                            aria-expanded={historyId === item.id}
                            disabled={busy}
                            onClick={() => {
                              setSelected(null);
                              setAdding(false);
                              setHistory(null);
                              setHistoryError("");
                              setHistoryId(
                                historyId === item.id ? null : item.id,
                              );
                            }}
                          >
                            {historyId === item.id
                              ? "Hide history"
                              : "View history"}
                          </button>
                        </div>
                      </td>
                    </tr>
                    {selected?.id === item.id && (
                      <tr>
                        <td colSpan={3} className="packaging-expanded">
                          <form
                            className="sku-form"
                            tabIndex={-1}
                            ref={(node) => {
                              editor.current = node;
                            }}
                            onSubmit={adjust}
                          >
                            <div className="section-heading">
                              <h2>Adjust stock</h2>
                              <span>{selected.stock} pcs on hand</span>
                            </div>
                            <p className="packaging-caption">
                              {packagingLabel(selected)}
                            </p>
                            <div className="packaging-adjust-controls">
                              <label>
                                Adjustment
                                <select name="direction">
                                  <option value="increase">Add stock</option>
                                  <option value="decrease">
                                    Decrease stock
                                  </option>
                                </select>
                              </label>
                              <label>
                                <span>by</span>
                                <input
                                  type="number"
                                  min="1"
                                  max="1000000000"
                                  step="1"
                                  name="quantity"
                                  aria-label="Adjustment quantity in pcs"
                                  required
                                />
                                <span>pcs</span>
                              </label>
                            </div>
                            <label>
                              Remarks
                              <input
                                name="reason"
                                required
                                maxLength={300}
                                placeholder="e.g. Stock received or used"
                              />
                            </label>
                            <div className="button-row">
                              <button
                                className="primary-button"
                                disabled={busy}
                              >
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
                            </div>
                          </form>
                        </td>
                      </tr>
                    )}
                    {historyId === item.id && (
                      <tr>
                        <td colSpan={3} className="packaging-expanded">
                          <section
                            className="packaging-history"
                            aria-label={`Stock history for ${packagingLabel(item)}`}
                          >
                            <h3>Stock history</h3>
                            {historyError ? (
                              <p role="alert">{historyError}</p>
                            ) : history === null ? (
                              <p role="status">Loading stock history…</p>
                            ) : !history.length ? (
                              <p>No stock changes yet.</p>
                            ) : (
                              <table aria-label="Last 10 stock changes">
                                <thead>
                                  <tr>
                                    <th>Date</th>
                                    <th>Adjustment</th>
                                    <th>Remarks</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {history.map((movement) => (
                                    <tr key={movement.id}>
                                      <td>
                                        <time dateTime={movement.timestamp}>
                                          {new Date(
                                            movement.timestamp,
                                          ).toLocaleString()}
                                        </time>
                                      </td>
                                      <td>
                                        {movement.delta > 0 ? "+" : "−"}
                                        {Math.abs(
                                          movement.delta,
                                        ).toLocaleString()}{" "}
                                        pcs
                                      </td>
                                      <td>
                                        {movement.remarks}
                                        {movement.packingId && (
                                          <small>{movement.packingId}</small>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </section>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

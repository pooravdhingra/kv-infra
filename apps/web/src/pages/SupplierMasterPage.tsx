import { skuItemLabel } from "@kv-infra/shared";
import { useEffect, useState, type FormEvent } from "react";
import type { Sku, Supplier } from "@kv-infra/shared";
import {
  addSupplier,
  apiErrorMessage,
  editSupplier,
  listSkus,
  listSupplierMaster,
} from "../api/client";

const emptyForm = { sku: "", name: "", number: "", priority: "1" };

export const SupplierMasterPage = () => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [skus, setSkus] = useState<Sku[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [original, setOriginal] = useState<Supplier>();
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    void Promise.all([listSupplierMaster(), listSkus()])
      .then(([items, activeSkus]) => {
        setSuppliers(items);
        setSkus(activeSkus);
      })
      .catch((failure) => setError(apiErrorMessage(failure)))
      .finally(() => setLoading(false));
  }, []);

  const selectedSku = skus.find((sku) => sku.sku === form.sku);
  const query = search.trim().toLowerCase();
  const filtered = suppliers.filter(({ sku, itemDescription, name, number }) =>
    [sku, itemDescription, name, number]
      .join(" ")
      .toLowerCase()
      .includes(query),
  );

  const reset = () => {
    setOriginal(undefined);
    setForm(emptyForm);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !selectedSku) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const input = { ...form, priority: Number(form.priority) };
      const saved = original
        ? await editSupplier({ ...input, originalNumber: original.number })
        : await addSupplier(input);
      setSuppliers((current) =>
        [
          ...current.filter(
            (supplier) =>
              !original ||
              supplier.sku !== original.sku ||
              supplier.number !== original.number,
          ),
          saved,
        ].sort(
          (a, b) =>
            a.sku.localeCompare(b.sku) ||
            a.priority - b.priority ||
            a.name.localeCompare(b.name),
        ),
      );
      reset();
      setMessage(`${saved.name} saved for ${saved.sku}.`);
    } catch (failure) {
      setError(apiErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="page-panel">
      <a className="back-link" href="/supplier-requests">
        ← Supplier requests
      </a>
      <h1>Supplier Master</h1>
      <div className="supplier-master-layout">
        <section aria-label="Supplier directory">
          <input
            className="search-input"
            type="search"
            aria-label="Search suppliers"
            placeholder="Search by SKU, item, name or phone"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {loading ? (
            <p>Loading suppliers…</p>
          ) : (
            <div className="data-table">
              <table className="supplier-master-table">
                <thead>
                  <tr>
                    <th scope="col">SKU / item</th>
                    <th scope="col">Supplier</th>
                    <th scope="col">Phone</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((supplier, index) => (
                    <tr
                      key={JSON.stringify([
                        supplier.sku,
                        supplier.number,
                        index,
                      ])}
                    >
                      <td>
                        <strong>{supplier.sku}</strong>
                        <small>
                          {[
                            supplier.itemDescription,
                            skus.find((sku) => sku.sku === supplier.sku)?.model,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </td>
                      <td>{supplier.name}</td>
                      <td>{supplier.number}</td>
                      <td>{supplier.priority}</td>
                      <td>
                        <button
                          type="button"
                          className="text-button"
                          disabled={saving}
                          aria-label={`Edit ${supplier.name} for ${supplier.sku}`}
                          onClick={() => {
                            setOriginal(supplier);
                            setForm({
                              sku: supplier.sku,
                              name: supplier.name,
                              number: supplier.number,
                              priority: String(supplier.priority),
                            });
                            setError("");
                            setMessage("");
                          }}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {filtered.length === 0 && (
                <p className="table-empty">No matching suppliers.</p>
              )}
            </div>
          )}
        </section>
        <form
          className="sku-form supplier-master-form"
          autoComplete="off"
          onSubmit={submit}
        >
          <h2>{original ? "Edit supplier" : "Add supplier"}</h2>
          <label>
            SKU
            <select
              required
              disabled={Boolean(original) || loading || saving}
              value={form.sku}
              onChange={(event) =>
                setForm({ ...form, sku: event.target.value })
              }
            >
              <option value="">Select an active SKU</option>
              {skus.map((sku) => (
                <option key={sku.sku} value={sku.sku}>
                  {skuItemLabel(sku)}
                </option>
              ))}
            </select>
          </label>
          <label>
            Supplier name
            <input
              required
              maxLength={150}
              value={form.name}
              onChange={(event) =>
                setForm({ ...form, name: event.target.value })
              }
            />
          </label>
          <label>
            Phone number
            <input
              required
              type="tel"
              name="supplier-phone"
              autoComplete="tel"
              maxLength={30}
              value={form.number}
              onChange={(event) =>
                setForm({ ...form, number: event.target.value })
              }
            />
          </label>
          <label>
            Priority
            <input
              required
              type="number"
              name="supplier-sort-rank"
              autoComplete="off"
              min="1"
              step="1"
              value={form.priority}
              onChange={(event) =>
                setForm({ ...form, priority: event.target.value })
              }
            />
            <small>Lower numbers are offered first.</small>
          </label>
          {error && (
            <p className="notice error-notice" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          <div className="button-row">
            <button
              className="primary-button"
              disabled={saving || !selectedSku || loading}
            >
              {saving ? "Saving…" : original ? "Save supplier" : "Add supplier"}
            </button>
            {original && (
              <button
                type="button"
                className="secondary-button"
                disabled={saving}
                onClick={() => {
                  reset();
                  setError("");
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>
    </section>
  );
};

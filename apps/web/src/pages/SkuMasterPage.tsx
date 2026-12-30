import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import {
  skuCreationUnits,
  skuOems,
  type Sku,
  type SkuOem,
  type SkuModel,
} from "@kv-infra/shared";

import {
  apiErrorMessage,
  addSkuModel,
  createSku,
  deleteSku,
  listSkus,
  updateSku,
} from "../api/client";

import { SkuModelSelect, useSkuModels } from "../components/SkuModelSelect";

type NumericSkuField =
  "quantityPerCarton" | "weightPerCarton" | "length" | "breadth" | "height";

type SkuForm = Omit<Sku, NumericSkuField> &
  Record<NumericSkuField, number | "">;

const emptySku: SkuForm = {
  sku: "",
  model: "",
  itemDescription: "",
  quantityPerCarton: "",
  unit: "pcs",
  weightPerCarton: "",
  length: "",
  breadth: "",
  height: "",
};

const numberFields = [
  ["quantityPerCarton", "Quantity / CTN"],
  ["weightPerCarton", "Weight / CTN (kg)"],
  ["length", "Length (in)"],
  ["breadth", "Breadth (in)"],
  ["height", "Height (in)"],
] as const;

const skuToForm = (sku: Sku): SkuForm => ({
  ...sku,
  model: sku.model ?? "",
  quantityPerCarton: sku.quantityPerCarton || "",
  weightPerCarton: sku.weightPerCarton || "",
  length: sku.length || "",
  breadth: sku.breadth || "",
  height: sku.height || "",
});

const displayPackingValue = (value: number, suffix = "") =>
  value > 0 ? `${value}${suffix}` : "Missing";

export const SkuMasterPage = () => {
  const [skus, setSkus] = useState<Sku[]>([]);
  const [form, setForm] = useState<SkuForm>(emptySku);
  const [oem, setOem] = useState<SkuOem>("Bajaj");
  const { models, setModels, modelError } = useSkuModels();
  const [manageModels, setManageModels] = useState(false);
  const [editing, setEditing] = useState(false);
  const [search, setSearch] = useState("");
  const [missingModelOnly] = useState(
    () =>
      new URLSearchParams(window.location.search).get("missingModel") === "1",
  );
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingAction, setSavingAction] = useState<"save" | "delete" | "">("");
  const saving = Boolean(savingAction);
  const [formCollapsed, setFormCollapsed] = useState(false);
  const requestedSku = useRef(
    new URLSearchParams(window.location.search).get("sku")?.toUpperCase() ?? "",
  );
  const handledRequestedSku = useRef(false);

  const load = async () => {
    setLoading(true);
    try {
      const items = await listSkus();
      setSkus(items);
      if (!handledRequestedSku.current) {
        handledRequestedSku.current = true;
        const requested = items.find(
          (item) => item.sku === requestedSku.current,
        );
        if (requested) {
          setForm(skuToForm(requested));
          setEditing(true);
          setFormCollapsed(false);
        }
      }
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => void load(), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSavingAction("save");
    setMessage("");
    try {
      const details = {
        itemDescription: form.itemDescription,
        unit: form.unit,
        quantityPerCarton:
          form.quantityPerCarton === "" ? 0 : form.quantityPerCarton,
        weightPerCarton: form.weightPerCarton === "" ? 0 : form.weightPerCarton,
        length: form.length === "" ? 0 : form.length,
        breadth: form.breadth === "" ? 0 : form.breadth,
        height: form.height === "" ? 0 : form.height,
      };
      if (editing) {
        await updateSku(form.sku, {
          ...details,
          ...(form.model ? { model: form.model } : {}),
        });
        setMessage(`${form.sku} updated.`);
      } else {
        const created = await createSku({
          ...details,
          unit: form.unit as (typeof skuCreationUnits)[number],
          oem,
          model: form.model ?? "",
        });
        setMessage(`${created.sku} created with its inventory row.`);
      }
      setForm(emptySku);
      setOem("Bajaj");
      setEditing(false);
      await load();
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setSavingAction("");
    }
  };

  const filtered = skus.filter(
    (sku) =>
      (!missingModelOnly || !sku.model?.trim()) &&
      `${sku.sku} ${sku.itemDescription} ${sku.oem ?? ""} ${sku.model ?? ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );

  const remove = async () => {
    if (!editing) return;
    const sku = form.sku;
    const confirmed = window.confirm(
      `Delete ${sku}? It will be removed from active SKU and Inventory views.`,
    );
    if (!confirmed) return;

    setSavingAction("delete");
    setMessage("");
    try {
      await deleteSku(sku);
      setForm(emptySku);
      setEditing(false);
      setMessage(`${sku} deleted.`);
      await load();
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setSavingAction("");
    }
  };

  const skuForm = (
    <form
      id={editing ? "sku-inline-editor" : "sku-editor"}
      className="sku-form"
      onSubmit={submit}
    >
      <div className="section-heading">
        <h2>{editing ? `Edit ${form.sku}` : "Create new SKU"}</h2>
        {editing && (
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setEditing(false);
              setForm(emptySku);
            }}
          >
            Cancel
          </button>
        )}
      </div>
      {editing && (
        <label>
          SKU
          <input value={form.sku} disabled />
        </label>
      )}
      {!editing && (
        <label>
          OEM
          <select
            value={oem}
            onChange={(event) => {
              setOem(event.target.value as SkuOem);
              setForm({ ...form, model: "" });
            }}
          >
            {skuOems.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
      )}
      {editing && (
        <label>
          OEM
          <input value={form.oem ?? "Other"} disabled />
        </label>
      )}
      <SkuModelSelect
        oem={editing ? (form.oem ?? "Other") : oem}
        value={form.model ?? ""}
        models={models}
        required={!editing || Boolean(form.model)}
        onChange={(model) => setForm({ ...form, model })}
      />
      <label>
        Item description
        <input
          value={form.itemDescription}
          required
          onChange={(event) =>
            setForm({ ...form, itemDescription: event.target.value })
          }
        />
      </label>
      <label>
        Unit
        <select
          value={form.unit}
          onChange={(event) =>
            setForm({ ...form, unit: event.target.value as Sku["unit"] })
          }
        >
          {editing && !skuCreationUnits.some((unit) => unit === form.unit) && (
            <option>{form.unit}</option>
          )}
          {skuCreationUnits.map((unit) => (
            <option key={unit}>{unit}</option>
          ))}
        </select>
      </label>
      <div className="form-grid">
        {numberFields.map(([name, label]) => (
          <label key={name}>
            {label}
            <input
              type="number"
              min="0"
              step="any"

              placeholder="Missing"
              value={form[name]}
              onChange={(event) => {
                const value = event.target.value;
                setForm({
                  ...form,
                  [name]: value === "" ? "" : event.target.valueAsNumber,
                });
              }}
            />
          </label>
        ))}
      </div>
      {editing && message && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      <div className="sku-form-actions">
        <button
          className="primary-button"
          aria-busy={savingAction === "save"}
          disabled={saving || (!editing && !form.model)}
        >
          {saving ? "Saving…" : editing ? "Save changes" : "Save SKU"}
        </button>
        {editing && (
          <button
            type="button"
            className="danger-button"
            aria-busy={savingAction === "delete"}
            disabled={saving}
            onClick={remove}
          >
            Delete SKU
          </button>
        )}
      </div>
    </form>
  );

  return (
    <section className="page-panel">
      <div className="page-title-row">
        <div>
          <h1>SKU</h1>
        </div>
        <button
          type="button"
          className="secondary-button"
          aria-expanded={manageModels}
          aria-controls="model-manager"
          onClick={() => setManageModels((open) => !open)}
        >
          {manageModels ? "Hide model management" : "Manage models"}
        </button>
      </div>

      {manageModels && (
        <ModelManager
          models={models}
          onAdded={(entry) =>
            setModels((current) =>
              current.some(
                (item) => item.oem === entry.oem && item.model === entry.model,
              )
                ? current
                : [...current, entry],
            )
          }
        />
      )}
      {message && (formCollapsed || (!editing && !form.sku)) && (
        <div className="notice" role="status">
          {message}
        </div>
      )}
      {modelError && <p role="alert">{modelError}</p>}

      <div
        className={`master-layout ${editing || formCollapsed ? "form-collapsed" : ""}`}
      >
        <div className="sku-list-panel">
          {missingModelOnly && (
            <p>
              Showing SKUs missing a model. <a href="/skus">Show all SKUs</a>
            </p>
          )}
          <input
            className="search-input"
            aria-label="Search SKU, item description, OEM, or model"
            placeholder="Search SKU, item, OEM or model"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {loading ? (
            <p>Loading…</p>
          ) : (
            <div className="data-table" role="table" aria-label="SKU list">
              <div className="table-row table-head" role="row">
                <span>SKU</span>
                <span>Item description</span>
                <span>Qty / CTN</span>
                <span>Unit</span>
                <span>Weight / CTN (kg)</span>
                <span>Length</span>
                <span>Breadth</span>
                <span>Height</span>
                <span />
              </div>
              {filtered.map((sku) => (
                <Fragment key={sku.sku}>
                  <div className="table-row" role="row">
                    <strong>{sku.sku}</strong>
                    <span>
                      {sku.itemDescription}
                      <small className="sku-model-meta">
                        {[sku.oem, sku.model].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span>{displayPackingValue(sku.quantityPerCarton)}</span>
                    <span>{sku.unit}</span>
                    <span>
                      {displayPackingValue(sku.weightPerCarton, " kg")}
                    </span>
                    <span>{displayPackingValue(sku.length, " in")}</span>
                    <span>{displayPackingValue(sku.breadth, " in")}</span>
                    <span>{displayPackingValue(sku.height, " in")}</span>
                    <button
                      className="text-button"
                      aria-expanded={editing && form.sku === sku.sku}
                      disabled={saving}
                      onClick={() => {
                        setForm(skuToForm(sku));
                        setEditing(true);
                        setFormCollapsed(false);
                        setMessage("");
                      }}
                    >
                      Edit
                    </button>
                  </div>
                  {editing && form.sku === sku.sku && (
                    <div className="sku-inline-editor" role="row">
                      <div role="cell" aria-colspan={9}>
                        {skuForm}
                      </div>
                    </div>
                  )}
                </Fragment>
              ))}
              {!loading && filtered.length === 0 && (
                <div className="table-empty">No SKUs found.</div>
              )}
            </div>
          )}
        </div>

        <aside
          className={`sku-form-panel ${editing || formCollapsed ? "is-collapsed" : ""}`}
        >
          <button
            type="button"
            className="form-collapse-button"
            aria-expanded={!editing && !formCollapsed}
            aria-controls="sku-editor"
            disabled={saving}
            onClick={() => {
              if (editing) {
                setEditing(false);
                setForm(emptySku);
                setMessage("");
                setFormCollapsed(false);
              } else setFormCollapsed((collapsed) => !collapsed);
            }}
          >
            {editing || formCollapsed ? "← Add SKU" : "Hide form →"}
          </button>
          {!editing && skuForm}
        </aside>
      </div>
    </section>
  );
};

const ModelManager = ({
  models,
  onAdded,
}: {
  models: SkuModel[];
  onAdded: (entry: SkuModel) => void;
}) => {
  const [oem, setOem] = useState<SkuOem>("Bajaj");
  const [model, setModel] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const entry = await addSkuModel({ oem, model });
      onAdded(entry);
      setModel("");
      setMessage(`${entry.model} added under ${entry.oem}.`);
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      id="model-manager"
      className="sku-model-manager"
      aria-labelledby="model-manager-title"
    >
      <h2 id="model-manager-title">Manage models</h2>
      <form className="sku-form" onSubmit={submit}>
        <div className="form-grid">
          <label>
            Model OEM
            <select
              value={oem}
              onChange={(event) => {
                setOem(event.target.value as SkuOem);
                setMessage("");
              }}
            >
              {skuOems.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          </label>
          <label>
            New model name
            <input
              value={model}
              required
              maxLength={100}
              onChange={(event) => setModel(event.target.value)}
            />
          </label>
        </div>
        <button className="primary-button" disabled={saving || !model.trim()}>
          Add model
        </button>
        {message && <p role="status">{message}</p>}
      </form>
      <h3>{oem} models</h3>
      <ul className="sku-model-list">
        {models
          .filter((entry) => entry.oem === oem)
          .map((entry) => (
            <li key={entry.model}>{entry.model}</li>
          ))}
      </ul>
      {!models.some((entry) => entry.oem === oem) && (
        <p>No models added yet.</p>
      )}
    </section>
  );
};

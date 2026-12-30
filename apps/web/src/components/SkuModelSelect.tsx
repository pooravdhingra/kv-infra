import { useEffect, useState } from "react";
import type { SkuModel, SkuOem } from "@kv-infra/shared";
import { apiErrorMessage, listSkuModels } from "../api/client";

export const useSkuModels = (enabled = true) => {
  const [models, setModels] = useState<SkuModel[]>([]);
  const [modelError, setModelError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void listSkuModels()
      .then((items) => {
        if (active) {
          setModelError("");
          setModels(items);
        }
      })
      .catch((error) => {
        if (active) setModelError(apiErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [enabled]);
  return { models, setModels, modelError };
};

export const SkuModelSelect = ({
  oem,
  value,
  models,
  onChange,
  required = true,
}: {
  oem: SkuOem;
  value: string;
  models: SkuModel[];
  onChange: (model: string) => void;
  required?: boolean;
}) => {
  const options = models
    .filter((entry) => entry.oem === oem)
    .sort((a, b) =>
      a.model.localeCompare(b.model, undefined, { numeric: true }),
    );
  return (
    <label>
      Model
      <select
        value={value}
        required={required}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="" disabled={required}>
          {options.length ? "Select model" : "No models for this OEM"}
        </option>
        {value && !options.some(({ model }) => model === value) && (
          <option value={value}>{value}</option>
        )}
        {options.map(({ model }) => (
          <option key={model} value={model}>
            {model}
          </option>
        ))}
      </select>
    </label>
  );
};

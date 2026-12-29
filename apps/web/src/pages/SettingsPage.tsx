import { useEffect, useState } from "react";
import type {
  GoogleConnectionTestResponse,
  GoogleStatusResponse,
} from "@kv-infra/shared";

import {
  apiErrorMessage,
  disconnectGoogle,
  getGoogleAuthUrl,
  getGoogleStatus,
  testGoogleConnection,
  getPublicTools,
} from "../api/client";

type Status = GoogleStatusResponse["data"];
type TestResult = GoogleConnectionTestResponse["data"];

export const SettingsPage = () => {
  const [status, setStatus] = useState<Status | null>(null);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [message, setMessage] = useState("");
  const [busyAction, setBusyAction] = useState<
    "connect" | "test" | "disconnect" | ""
  >("");
  const busy = Boolean(busyAction);
  const [publicSkuFormUrl, setPublicSkuFormUrl] = useState<string | null>(null);
  const [publicToolMessage, setPublicToolMessage] = useState("");

  const refresh = async () => setStatus(await getGoogleStatus());

  useEffect(() => {
    void refresh().catch((error) => setMessage(apiErrorMessage(error)));
    void getPublicTools()
      .then((tools) => setPublicSkuFormUrl(tools.skuFormUrl))
      .catch(() => setPublicSkuFormUrl(null));
    if (
      new URLSearchParams(window.location.search).get("google") === "connected"
    ) {
      setMessage("Google authorization saved. Test the connection next.");
    }
  }, []);

  const connect = async () => {
    setBusyAction("connect");
    setMessage("");
    try {
      window.location.assign(await getGoogleAuthUrl());
    } catch (error) {
      setMessage(apiErrorMessage(error));
      setBusyAction("");
    }
  };

  const test = async () => {
    setBusyAction("test");
    setMessage("");
    try {
      setTestResult(await testGoogleConnection());
      setMessage("Connection and required sheet headers verified.");
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setBusyAction("");
    }
  };

  const disconnect = async () => {
    setBusyAction("disconnect");
    setMessage("");
    try {
      await disconnectGoogle();
      setTestResult(null);
      await refresh();
      setMessage("Local Google authorization removed.");
    } catch (error) {
      setMessage(apiErrorMessage(error));
    } finally {
      setBusyAction("");
    }
  };

  return (
    <section className="page-panel narrow-panel">
      <h1>Connections</h1>
      <div className="settings-section">
        <div className="section-heading">
          <h2>Google Sheets</h2>
        </div>

        <div className="status-card">
          <div>
            <span className={`status-dot ${status?.connected ? "ok" : ""}`} />
            <strong>{status?.connected ? "Connected" : "Not connected"}</strong>
          </div>
          <span>
            {status?.configured
              ? "Environment configured"
              : "Environment incomplete"}
          </span>
        </div>

        {status && status.missingConfiguration.length > 0 && (
          <div className="notice error-notice">
            Missing: <code>{status.missingConfiguration.join(", ")}</code>
          </div>
        )}
        {message && <div className="notice">{message}</div>}

        <div className="button-row">
          {!status?.connected && (
            <button
              className="primary-button"
              aria-busy={busyAction === "connect"}
              onClick={connect}
              disabled={busy || !status?.configured}
            >
              Connect Google
            </button>
          )}
          {status?.connected && (
            <>
              <button
                className="primary-button"
                aria-busy={busyAction === "test"}
                onClick={test}
                disabled={busy}
              >
                Test Sheets connection
              </button>
              <button
                className="secondary-button"
                aria-busy={busyAction === "connect"}
                onClick={connect}
                disabled={busy}
              >
                Reconnect Google
              </button>
              <button
                className="secondary-button"
                aria-busy={busyAction === "disconnect"}
                onClick={disconnect}
                disabled={busy}
              >
                Disconnect
              </button>
            </>
          )}
        </div>

        {testResult && (
          <dl className="result-list">
            <div>
              <dt>Master</dt>
              <dd>{testResult.masterSpreadsheet.title}</dd>
            </div>
            <div>
              <dt>Orders</dt>
              <dd>{testResult.ordersSpreadsheet.title}</dd>
            </div>
            <div>
              <dt>Verified tabs</dt>
              <dd>{testResult.verifiedSheets.join(", ")}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className="settings-section">
        <div className="section-heading">
          <h2>Mobile SKU form</h2>
        </div>
        {publicSkuFormUrl ? (
          <div className="public-tool-link">
            <input
              aria-label="Mobile SKU form link"
              readOnly
              value={publicSkuFormUrl}
            />
            <button
              type="button"
              className="secondary-button"
              onClick={() =>
                void navigator.clipboard
                  .writeText(publicSkuFormUrl)
                  .then(() =>
                    setPublicToolMessage("Mobile SKU form link copied."),
                  )
                  .catch(() =>
                    setPublicToolMessage(
                      "Could not copy the link. Select it manually.",
                    ),
                  )
              }
            >
              Copy link
            </button>
          </div>
        ) : (
          <div className="notice error-notice">
            Set PUBLIC_SKU_FORM_TOKEN to enable the permanent SKU form.
          </div>
        )}
        {publicToolMessage && <div className="notice">{publicToolMessage}</div>}
      </div>
    </section>
  );
};

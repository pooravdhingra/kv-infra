import { useEffect, useState, type PropsWithChildren } from "react";
import type { AuthRole } from "@kv-infra/shared";

import { getGoogleStatus } from "../api/client";

const links = [
  ["/", "Home"],
  ["/skus", "SKU"],
  ["/orders", "Orders"],
  ["/receiving", "Receive"],
  ["/packing", "Packing"],
  ["/inventory", "Inventory"],
  ["/packaging-materials", "Packaging Materials"],
  ["/supplier-requests", "Suppliers"],
  ["/settings", "Settings"],
] as const;

export const AppShell = ({
  children,
  role,
  onLogout,
}: PropsWithChildren<{
  role: AuthRole;
  onLogout: () => Promise<void>;
}>) => {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    void getGoogleStatus()
      .then((status) => setConnected(status.connected))
      .catch(() => setConnected(false));
  }, []);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <header className="topbar">
        <a className="brand" href="/" aria-label="KV Operations OS home">
          <img src="/kv-logo.png" alt="" width="40" height="40" />
          <span className="brand-copy">
            <span className="eyebrow">KV Infra</span>
            <strong>Operations OS</strong>
          </span>
        </a>
        <div className="connection-group">
          <a
            className={`connection ${connected ? "is-connected" : ""}`}
            href="/settings"
          >
            <i />{" "}
            {connected === null
              ? "Checking Google…"
              : connected
                ? "Sheets connected"
                : "Sheets offline"}
          </a>
          <span className="session-role">
            {role === "OWNER" ? "Owner" : "Operator"}
          </span>
          <button
            type="button"
            className="text-button logout-button"
            aria-busy={loggingOut}
            disabled={loggingOut}
            onClick={() => {
              setLoggingOut(true);
              void onLogout().finally(() => setLoggingOut(false));
            }}
          >
            Log out
          </button>
        </div>
      </header>
      <nav className="nav" aria-label="Main navigation">
        {links.map(([to, label]) => {
          const path = window.location.pathname;
          const active =
            path === to || (to !== "/" && path.startsWith(`${to}/`));
          return (
            <a
              key={to}
              href={to}
              className={active ? "active" : ""}
              aria-current={
                active ? (path === to ? "page" : "location") : undefined
              }
            >
              {label}
            </a>
          );
        })}
      </nav>
      <main id="main-content" tabIndex={-1}>
        {children}
      </main>
    </div>
  );
};

"use client";
import { useState } from "react";
import type { Order } from "@/lib/types";

export function TestHelper({ orders, error, onReset }: { orders: Order[]; error: string; onReset: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <section className="card" aria-label="Test helper">
      <header>
        <h2>Sample orders</h2>
        <button className="link" disabled={busy} onClick={async () => { setBusy(true); await onReset(); setBusy(false); }}>
          {busy ? "Resetting" : "Reset demo data"}
        </button>
      </header>
      <p className="hint">Give Aria an order ID and its phone digits.</p>
      {error && <p className="error-text" role="alert">{error}</p>}
      {!error && orders.length === 0 && <p className="hint">No orders yet. Press Reset demo data to load them.</p>}
      <ul className="orders">
        {orders.map((o) => (
          <li key={o.order_id}>
            <div className="row"><b className="mono">{o.order_id}</b><span className="mono digits">{o.phone_last4}</span></div>
            <div>{o.item}</div>
            <div className="row small">
              <span>{o.customer}, ₹{o.value.toLocaleString("en-IN")} {o.payment}</span>
              <span className={`tag ${o.status.toLowerCase().replaceAll(" ", "-")}`}>{o.status}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

"use client";
import { CallDetails, words } from "@/components/CallDetails";
import type { Call } from "@/lib/types";

export const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

type Props = { calls: Call[] | null; error: string; openId: string | null; onOpen: (id: string | null) => void };

export function History({ calls, error, openId, onOpen }: Props) {
  return (
    <main className={openId ? "history split" : "history"}>
      <section className="card">
        <header><h2>Past calls</h2></header>
        {error && <p className="banner" role="alert">{error}</p>}
        {!calls && !error && <p className="hint">Loading calls.</p>}
        {calls?.length === 0 && <p className="hint">No calls yet. Finished calls are listed here.</p>}
        <ul className="calls">
          {calls?.map((c) => (
            <li key={c.id}>
              <button className={c.id === openId ? "open" : ""} onClick={() => onOpen(c.id)}>
                <span className="row"><b>{c.record!.call_id}</b><span className="small">{when(c.started_at)}</span></span>
                <span className="row"><span>{words(c.record!.customer_intent)}</span><span className={`tag ${c.record!.resolution_status.toLowerCase()}`}>{words(c.record!.resolution_status)}</span></span>
                <span className="small">{c.record!.call_summary}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {openId && <CallDetails id={openId} onClose={() => onOpen(null)} />}
    </main>
  );
}

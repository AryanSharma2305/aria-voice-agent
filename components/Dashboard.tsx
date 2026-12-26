"use client";
// Section 4, option A: what is happening on calls, and who needs a call back.
import { useState } from "react";
import { words } from "@/components/CallDetails";
import { when } from "@/components/History";
import { followUpReason, summarise } from "@/lib/stats";
import type { Call } from "@/lib/types";

const PERIODS = { Today: 1, "Last 7 days": 7, "All time": Infinity } as const;
type Period = keyof typeof PERIODS;

function inPeriod(call: Call, period: Period): boolean {
  if (period === "All time") return true;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (PERIODS[period] - 1));
  return new Date(call.started_at) >= start;
}

type Props = { calls: Call[] | null; error: string; onOpen: (id: string) => void; onDone: (id: string) => Promise<void> };

export function Dashboard({ calls, error, onOpen, onDone }: Props) {
  const [period, setPeriod] = useState<Period>("Last 7 days");
  const s = summarise((calls ?? []).filter((c) => inPeriod(c, period)));
  const most = Math.max(1, ...s.reasons.map((r) => r.total));

  if (error) return <main className="dash"><p className="banner" role="alert">{error}</p></main>;
  if (!calls) return <main className="dash"><p className="hint">Loading calls.</p></main>;
  return (
    <main className="dash">
      <div className="choices" role="radiogroup" aria-label="Period">
        {(Object.keys(PERIODS) as Period[]).map((p) => (
          <label key={p}><input type="radio" name="period" checked={p === period} onChange={() => setPeriod(p)} /><span>{p}</span></label>
        ))}
      </div>

      <div className="tiles">
        <div className="card"><span>Calls handled</span><b>{s.handled}</b></div>
        <div className="card"><span>Resolved by Aria</span><b>{s.resolvedShare === null ? "–" : `${Math.round(s.resolvedShare * 100)}%`}</b><small>{s.resolved} of {s.handled} calls</small></div>
        <div className="card"><span>Typical response time</span><b>{s.typicalResponseMs === null ? "–" : `${(s.typicalResponseMs / 1000).toFixed(1)}s`}</b><small>Median, target under 2s</small></div>
        <div className="card"><span>Waiting for follow-up</span><b>{s.followUps.length}</b><small>{s.escalated} handed to a person</small></div>
      </div>

      <div className="dash-columns">
        <section className="card">
          <header><h2>Calls needing follow-up</h2></header>
          {s.followUps.length === 0 && <p className="hint">Nobody is waiting. Handed-over, unanswered and unhappy calls appear here.</p>}
          <ul className="follow">
            {s.followUps.map((c) => (
              <li key={c.id}>
                <div>
                  <button className="link" onClick={() => onOpen(c.id)}>{c.record!.call_id}</button> <span className="small">{when(c.started_at)}</span>
                  <p><b>{followUpReason(c)}</b></p>
                  <p className="small">{c.handoff?.summary ?? c.record!.call_summary}</p>
                </div>
                <button onClick={() => onDone(c.id)}>Mark done</button>
              </li>
            ))}
          </ul>
        </section>

        <section className="card">
          <header><h2>Why customers call</h2></header>
          {s.reasons.length === 0 && <p className="hint">No calls in this period.</p>}
          <table className="bars">
            <thead><tr><th>Reason</th><th>Calls</th></tr></thead>
            <tbody>
              {s.reasons.map((r) => (
                <tr key={r.intent} title={`${words(r.intent)}: ${r.total} of ${s.handled} calls (${Math.round((r.total / s.handled) * 100)}%)`}>
                  <th scope="row">{words(r.intent)}</th>
                  <td><i style={{ width: `${(r.total / most) * 82}%` }} /> {r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </main>
  );
}

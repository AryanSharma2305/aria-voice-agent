"use client";
// One finished call: its record, tools and full transcript.
import { useEffect, useState } from "react";
import { clock, HandoffCard } from "@/components/CallScreen";
import type { Call, Message } from "@/lib/types";

export const words = (code: string) => code.charAt(0) + code.slice(1).toLowerCase().replaceAll("_", " ");

export function CallDetails({ id, onClose }: { id: string; onClose: () => void }) {
  const [data, setData] = useState<{ call: Call; messages: Message[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    setData(null);
    setError("");
    fetch(`/api/calls/${id}`)
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        if (current) setData(body);
      })
      .catch((e) => current && setError(e instanceof TypeError ? "Cannot reach the server." : e.message));
    return () => {
      current = false;
    };
  }, [id]);

  if (error) return <section className="card"><p className="banner" role="alert">{error}</p><button onClick={onClose}>Back</button></section>;
  if (!data) return <section className="card"><p className="hint">Opening the call.</p></section>;

  const { call, messages } = data;
  const r = call.record!;
  return (
    <section className="card record" aria-label={`Record of ${r.call_id}`}>
      <header>
        <h2>{r.call_id}</h2>
        <button className="link" onClick={onClose}>Close</button>
      </header>
      <p>{r.call_summary}</p>
      <div className="record-columns">
        <dl>
          <dt>Reason for call</dt><dd>{words(r.customer_intent)}</dd>
          <dt>Outcome</dt><dd>{words(r.resolution_status)}</dd>
          <dt>Order</dt><dd>{r.order_id ?? "None"}</dd>
          <dt>Verified</dt><dd>{r.customer_verified ? "Yes" : "No"}</dd>
          <dt>Tools used</dt><dd className="mono">{r.tools_used.join(", ") || "None"}</dd>
        </dl>
        <dl>
          <dt>Language</dt><dd>{r.language}</dd>
          <dt>Sentiment</dt><dd>{words(r.customer_sentiment)}</dd>
          <dt>Speed</dt><dd>{r.voice_settings.speed}x</dd>
          <dt>Tone</dt><dd>{r.voice_settings.tone}</dd>
          <dt>Reply length</dt><dd>{r.voice_settings.reply_length}</dd>
        </dl>
      </div>
      {call.handoff && <HandoffCard handoff={call.handoff} />}
      <details>
        <summary>Show as JSON</summary>
        <pre>{JSON.stringify(r, null, 2)}</pre>
      </details>
      <h3>Transcript</h3>
      <ol className="transcript full">
        {messages.map((m) => {
          if (m.tool_calls) return null;
          if (m.role === "tool") {
            const refused = "error" in JSON.parse(m.content);
            return <li key={m.id} className={`tool ${refused ? "refused" : ""}`}><p>{m.tool_name}: {refused ? JSON.parse(m.content).error : "done"}</p></li>;
          }
          const aria = m.role === "assistant";
          const ms = aria ? call.latencies[m.turn] : undefined;
          return (
            <li key={m.id} className={aria ? "aria" : "customer"}>
              <span className="meta">
                {aria ? "Aria" : "Customer"} <time>{clock(m.created_at)}</time>
                {ms !== undefined && <b className={ms < 2000 ? "fast" : "slow"}>{(ms / 1000).toFixed(1)}s</b>}
              </span>
              <p>{m.content}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

"use client";
import { useEffect, useRef, useState } from "react";
import type { CallView } from "@/lib/client/call-session";
import type { Handoff } from "@/lib/types";

const STATUS: Record<CallView["status"], [string, string]> = {
  idle: ["Ready", "Press Start call and talk to Aria in English, Hindi or Hinglish."],
  connecting: ["Connecting", "Allow the microphone if your browser asks."],
  listening: ["Listening", "Go ahead, Aria can hear you."],
  thinking: ["Thinking", "Aria is working on her answer."],
  speaking: ["Speaking", "Talk over Aria any time to interrupt her."],
  ending: ["Saving", "Writing the call record."],
};

export const clock = (at: number | string) => new Date(at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export function HandoffCard({ handoff }: { handoff: Handoff }) {
  return (
    <section className="handoff" aria-label="Human handoff">
      <h3>Handed to a person <small>(simulated)</small></h3>
      <dl>
        <dt>Customer</dt><dd>{handoff.customer}</dd>
        <dt>Order</dt><dd>{handoff.order_id ?? "None given"}</dd>
        <dt>Reason</dt><dd>{handoff.reason}</dd>
        <dt>Summary</dt><dd>{handoff.summary}</dd>
      </dl>
    </section>
  );
}

type Props = { view: CallView; onStart: (useMic: boolean) => void; onEnd: () => void; onSend: (text: string) => void };

export function CallScreen({ view, onStart, onEnd, onSend }: Props) {
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const active = view.status !== "idle";
  const [title, help] = STATUS[view.status];

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [view.lines]);

  return (
    <section className="card call" aria-label="Call">
      <div className={`stage ${view.status}`}>
        <div className="orb" aria-hidden="true"><i /><i /><i /><i /><i /></div>
        <div>
          <p className="status" role="status">{title}</p>
          <p className="hint">{active && !view.micOn && view.label ? "No microphone. Type below to talk to Aria." : help}</p>
        </div>
        {active ? (
          <button className="end" onClick={onEnd} disabled={view.status === "ending"}>End call</button>
        ) : (
          <div className="starts">
            <button className="start" onClick={() => onStart(true)}>Start call</button>
            <button className="link" onClick={() => onStart(false)}>Start without a microphone</button>
          </div>
        )}
      </div>

      {view.error && <p className="banner" role="alert">{view.error}</p>}
      {view.handoff && <HandoffCard handoff={view.handoff} />}

      <ol className="transcript" ref={list} aria-label="Live transcript" aria-live="polite">
        {view.lines.length === 0 && <li className="empty">The conversation will appear here as you talk.</li>}
        {view.lines.map((l) => (
          <li key={l.id} className={`${l.role} ${l.ok === false ? "refused" : ""}`}>
            {l.role !== "tool" && (
              <span className="meta">
                {l.role === "aria" ? "Aria" : "Customer"} <time>{clock(l.at)}</time>
                {l.ms !== undefined && <b className={l.ms < 2000 ? "fast" : "slow"}>{(l.ms / 1000).toFixed(1)}s</b>}
                {l.interrupted && <em>interrupted</em>}
              </span>
            )}
            <p>{l.text}</p>
          </li>
        ))}
      </ol>

      {active && (
        <form onSubmit={(e) => { e.preventDefault(); onSend(draft); setDraft(""); }}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Or type a message" aria-label="Type a message" maxLength={500} />
          <button disabled={!draft.trim() || !view.label || view.status === "ending"}>Send</button>
        </form>
      )}
    </section>
  );
}

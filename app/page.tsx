"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CallScreen } from "@/components/CallScreen";
import { CallDetails } from "@/components/CallDetails";
import { ControlPanel } from "@/components/ControlPanel";
import { Dashboard } from "@/components/Dashboard";
import { History } from "@/components/History";
import { TestHelper } from "@/components/TestHelper";
import { CallSession, IDLE, type CallView } from "@/lib/client/call-session";
import { useSettings } from "@/lib/client/use-settings";
import type { Settings } from "@/lib/settings";
import type { Call, Order } from "@/lib/types";

const TABS = ["Call", "History", "Dashboard"] as const;

export default function Home() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Call");
  const { settings, save } = useSettings();
  const [view, setView] = useState<CallView>(IDLE);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersError, setOrdersError] = useState("");
  const [calls, setCalls] = useState<Call[] | null>(null);
  const [callsError, setCallsError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null); // the call open in History
  const [justEnded, setJustEnded] = useState<string | null>(null); // shown under the call screen
  const session = useRef<CallSession | null>(null);

  const loadOrders = useCallback(async (method: "GET" | "POST" = "GET") => {
    try {
      const response = await fetch("/api/orders", { method });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setOrders(body);
      setOrdersError("");
    } catch {
      setOrdersError("The orders could not be loaded. Check the database settings, then refresh.");
    }
  }, []);

  const loadCalls = useCallback(async () => {
    try {
      const response = await fetch("/api/calls");
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setCalls(body);
      setCallsError("");
    } catch {
      setCallsError("The call history could not be loaded. Check your connection, then open this tab again.");
    }
  }, []);

  useEffect(() => {
    if (tab !== "Call") void loadCalls();
  }, [tab, loadCalls]);

  useEffect(() => {
    void loadOrders();
    return () => void session.current?.end();
  }, [loadOrders]);

  const changeSettings = (next: Settings) => {
    save(next);
    if (session.current) session.current.settings = next; // used by Aria's next reply
  };

  const start = (useMic: boolean) => {
    setJustEnded(null);
    session.current = new CallSession(settings, {
      onChange: setView,
      onOrdersChanged: loadOrders,
      onEnded: setJustEnded,
    });
    void session.current.start(useMic);
  };

  const openCall = (id: string) => {
    setOpenId(id);
    setTab("History");
  };

  const markDone = async (id: string) => {
    const response = await fetch(`/api/calls/${id}`, { method: "PATCH", body: JSON.stringify({ follow_up_done: true }) }).catch(() => null);
    if (response?.ok) await loadCalls();
    else setCallsError("That follow-up could not be saved. Open this tab again and retry.");
  };

  return (
    <>
      <header className="top">
        <p className="brand"><b>Aura Skincare</b> support desk</p>
        <nav className="tabs">
          {TABS.map((t) => (
            <button key={t} aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>
          ))}
        </nav>
      </header>
      {tab === "History" && <History calls={calls} error={callsError} openId={openId} onOpen={setOpenId} />}
      {tab === "Dashboard" && <Dashboard calls={calls} error={callsError} onOpen={openCall} onDone={markDone} />}
      {/* Hidden rather than removed, so a call carries on while the manager looks at other tabs. */}
      <main className="desk" hidden={tab !== "Call"}>
        <ControlPanel settings={settings} onChange={changeSettings} inCall={view.status !== "idle"} />
        <div className="middle">
          <CallScreen view={view} onStart={start} onEnd={() => session.current?.end()} onSend={(t) => session.current?.sendText(t)} />
          {justEnded && <CallDetails id={justEnded} onClose={() => setJustEnded(null)} />}
        </div>
        <TestHelper orders={orders} error={ordersError} onReset={() => loadOrders("POST")} />
      </main>
    </>
  );
}

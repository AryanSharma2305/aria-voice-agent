"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { CallScreen } from "@/components/CallScreen";
import { ControlPanel } from "@/components/ControlPanel";
import { TestHelper } from "@/components/TestHelper";
import { CallSession, IDLE, type CallView } from "@/lib/client/call-session";
import { useSettings } from "@/lib/client/use-settings";
import type { Settings } from "@/lib/settings";
import type { Order } from "@/lib/types";

export default function Home() {
  const { settings, save } = useSettings();
  const [view, setView] = useState<CallView>(IDLE);
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersError, setOrdersError] = useState("");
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

  useEffect(() => {
    void loadOrders();
    return () => void session.current?.end();
  }, [loadOrders]);

  const changeSettings = (next: Settings) => {
    save(next);
    if (session.current) session.current.settings = next; // used by Aria's next reply
  };

  const start = (useMic: boolean) => {
    session.current = new CallSession(settings, {
      onChange: setView,
      onOrdersChanged: loadOrders,
      onEnded: () => {},
    });
    void session.current.start(useMic);
  };

  return (
    <>
      <header className="top">
        <p className="brand"><b>Aura Skincare</b> support desk</p>
      </header>
      <main className="desk">
        <ControlPanel settings={settings} onChange={changeSettings} inCall={view.status !== "idle"} />
        <CallScreen view={view} onStart={start} onEnd={() => session.current?.end()} onSend={(t) => session.current?.sendText(t)} />
        <TestHelper orders={orders} error={ordersError} onReset={() => loadOrders("POST")} />
      </main>
    </>
  );
}

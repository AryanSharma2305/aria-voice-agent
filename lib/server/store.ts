// The only file that talks to the database.
// With Supabase keys it uses Supabase. Without them, in local development and
// tests only, it keeps data in memory so the project can run with no accounts.
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { SEED_ORDERS } from "@/data/aura";
import type { Call, Message, Order } from "@/lib/types";
import type { Settings } from "@/lib/settings";

export type NewMessage = Omit<Message, "id" | "created_at">;

export interface Store {
  listOrders(): Promise<Order[]>;
  getOrder(orderId: string): Promise<Order | null>;
  /** Cancels only if the order is still in Processing. Returns false if it was not. */
  cancelIfProcessing(orderId: string): Promise<boolean>;
  resetOrders(): Promise<void>;
  createCall(settings: Settings): Promise<Call>;
  getCall(id: string): Promise<Call | null>;
  updateCall(id: string, patch: Partial<Call>): Promise<void>;
  listCalls(): Promise<Call[]>;
  countCallsSince(iso: string): Promise<number>;
  addMessage(message: NewMessage): Promise<number>;
  updateMessage(id: number, content: string): Promise<void>;
  deleteMessage(id: number): Promise<void>;
  listMessages(callId: string): Promise<Message[]>;
}

const blankCall = (settings: Settings) => ({
  ended_at: null,
  turn: 0,
  language: null,
  settings,
  verified_orders: [],
  failed_verifications: 0,
  pending_cancel: null,
  tools_used: [],
  handoff: null,
  latencies: {},
  record: null,
  follow_up_done: false,
});

export function createMemoryStore(): Store {
  let orders: Order[] = structuredClone(SEED_ORDERS);
  const calls: Call[] = [];
  let messages: Message[] = [];
  let nextId = 1;
  return {
    listOrders: async () => structuredClone(orders),
    getOrder: async (id) => structuredClone(orders.find((o) => o.order_id === id) ?? null),
    async cancelIfProcessing(id) {
      const order = orders.find((o) => o.order_id === id && o.status === "Processing");
      if (!order) return false;
      order.status = "Cancelled";
      return true;
    },
    async resetOrders() {
      orders = structuredClone(SEED_ORDERS);
    },
    async createCall(settings) {
      const call: Call = { id: randomUUID(), number: calls.length + 1, started_at: new Date().toISOString(), ...blankCall(settings) };
      calls.push(call);
      return structuredClone(call);
    },
    getCall: async (id) => structuredClone(calls.find((c) => c.id === id) ?? null),
    async updateCall(id, patch) {
      Object.assign(calls.find((c) => c.id === id) ?? {}, structuredClone(patch));
    },
    listCalls: async () => structuredClone(calls).reverse(),
    countCallsSince: async (iso) => calls.filter((c) => c.started_at >= iso).length,
    async addMessage(m) {
      messages.push({ ...structuredClone(m), id: nextId, created_at: new Date().toISOString() });
      return nextId++;
    },
    async updateMessage(id, content) {
      const m = messages.find((x) => x.id === id);
      if (m) m.content = content;
    },
    async deleteMessage(id) {
      messages = messages.filter((m) => m.id !== id);
    },
    listMessages: async (callId) => structuredClone(messages.filter((m) => m.call_id === callId)),
  };
}

function createSupabaseStore(url: string, key: string): Store {
  const db = createClient(url, key, { auth: { persistSession: false } });

  /** Supabase returns errors instead of throwing them, so turn them into real errors. */
  async function run<T>(query: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
    const { data, error } = await query;
    if (error) throw new Error(`Database error: ${error.message}`);
    return data;
  }

  return {
    listOrders: async () => (await run(db.from("orders").select("*").order("order_id"))) as Order[],
    getOrder: async (id) => (await run(db.from("orders").select("*").eq("order_id", id).maybeSingle())) as Order | null,
    async cancelIfProcessing(id) {
      // One statement: the status check and the change cannot be separated,
      // so two calls at the same moment cannot both succeed.
      const rows = await run(
        db.from("orders").update({ status: "Cancelled" }).eq("order_id", id).eq("status", "Processing").select("order_id"),
      );
      return (rows ?? []).length === 1;
    },
    async resetOrders() {
      await run(db.from("orders").upsert(SEED_ORDERS));
    },
    createCall: async (settings) => (await run(db.from("calls").insert(blankCall(settings)).select().single())) as Call,
    getCall: async (id) => (await run(db.from("calls").select("*").eq("id", id).maybeSingle())) as Call | null,
    async updateCall(id, patch) {
      await run(db.from("calls").update(patch).eq("id", id));
    },
    listCalls: async () =>
      (await run(db.from("calls").select("*").order("number", { ascending: false }).limit(500))) as Call[],
    async countCallsSince(iso) {
      const { count, error } = await db.from("calls").select("id", { count: "exact", head: true }).gte("started_at", iso);
      if (error) throw new Error(`Database error: ${error.message}`);
      return count ?? 0;
    },
    addMessage: async (m) => ((await run(db.from("messages").insert(m).select("id").single())) as { id: number }).id,
    async updateMessage(id, content) {
      await run(db.from("messages").update({ content }).eq("id", id));
    },
    async deleteMessage(id) {
      await run(db.from("messages").delete().eq("id", id));
    },
    listMessages: async (callId) => (await run(db.from("messages").select("*").eq("call_id", callId).order("id"))) as Message[],
  };
}

// Next.js reloads modules in development, so keep the one instance on globalThis.
const holder = globalThis as unknown as { ariaStore?: Store };

export function getStore(): Store {
  if (holder.ariaStore) return holder.ariaStore;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, NODE_ENV } = process.env;
  if (SUPABASE_URL && SUPABASE_SECRET_KEY) {
    return (holder.ariaStore = createSupabaseStore(SUPABASE_URL, SUPABASE_SECRET_KEY));
  }
  if (NODE_ENV === "production") throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are not set.");
  console.warn("No Supabase keys: using temporary in-memory data. It is lost on restart.");
  return (holder.ariaStore = createMemoryStore());
}

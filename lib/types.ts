// Shapes shared by the browser and the server.
import type { Settings } from "@/lib/settings";

export type OrderStatus = "Processing" | "Shipped" | "Out for Delivery" | "Delivered" | "Cancelled";

export type Order = {
  order_id: string;
  customer: string;
  phone_last4: string;
  item: string;
  value: number;
  payment: "Prepaid" | "COD";
  status: OrderStatus;
  notes: string;
  delivered_days_ago: number | null;
};

export type Language = "English" | "Hindi" | "Hinglish";

export type Handoff = {
  customer: string;
  order_id: string | null;
  reason: string;
  summary: string;
};

/** The structured record from the brief, saved when a call ends. */
export type CallRecord = {
  call_id: string;
  customer_intent: string;
  order_id: string | null;
  customer_verified: boolean;
  resolution_status: "RESOLVED" | "UNRESOLVED" | "ESCALATED";
  tools_used: string[];
  handed_off_to_human: boolean;
  language: Language;
  customer_sentiment: "POSITIVE" | "NEUTRAL" | "NEGATIVE";
  voice_settings: { speed: number; tone: string; reply_length: string };
  call_summary: string;
};

/** Everything the server remembers about one call. */
export type Call = {
  id: string; // random UUID: only the caller's browser knows it
  number: number; // 7 becomes CALL-0007
  started_at: string;
  ended_at: string | null;
  turn: number; // how many times the customer has spoken
  language: Language | null;
  settings: Settings;
  verified_orders: string[];
  failed_verifications: number;
  pending_cancel: { order_id: string; turn: number } | null;
  tools_used: string[];
  handoff: Handoff | null;
  latencies: Record<string, number>; // turn number -> response time in ms
  record: CallRecord | null;
  follow_up_done: boolean;
};

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

export type Message = {
  id: number;
  call_id: string;
  turn: number;
  role: "user" | "assistant" | "tool";
  content: string;
  tool_calls: ToolCall[] | null; // set when Aria asked to run tools
  tool_call_id: string | null; // set on a tool's answer
  tool_name: string | null;
  created_at: string;
};

/** One line of the stream that /api/turn sends to the browser. */
export type TurnEvent =
  | { type: "text"; text: string }
  | { type: "audio"; pcm: string } // base64, 16-bit mono at 24 kHz
  | { type: "tool"; name: string; ok: boolean; detail: string }
  | { type: "orders_changed" }
  | { type: "handoff"; handoff: Handoff }
  | { type: "done"; turn: number; end_call: boolean }
  | { type: "error"; message: string };

export const callLabel = (n: number) => `CALL-${String(n).padStart(4, "0")}`;

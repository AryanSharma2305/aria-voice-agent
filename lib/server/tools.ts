// Aria's three tools. The rules are enforced HERE, in code. The AI can ask for
// anything it likes, but these functions decide what actually happens.
import { isClearYes } from "@/lib/language";
import type { Store } from "@/lib/server/store";
import type { Call, Handoff, Order, TurnEvent } from "@/lib/types";

const MAX_FAILED_VERIFICATIONS = 5;

/** What the AI model is told about each tool. */
export const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "get_order_details",
      description:
        "Verify the caller and look up one order. Needs BOTH the order ID and the last 4 digits of the phone number, exactly as the customer said them. Never guess either one.",
      parameters: {
        type: "object",
        properties: {
          order_id: { type: "string", description: "For example ORD-101" },
          phone_last4: { type: "string", description: "Exactly 4 digits" },
        },
        required: ["order_id", "phone_last4"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancel_order",
      description:
        "Cancel an order the caller has already been verified for. Call it as soon as the customer asks to cancel: the first call only returns CONFIRMATION_REQUIRED. Ask the customer to confirm, then call it again after they say yes.",
      parameters: {
        type: "object",
        properties: { order_id: { type: "string" } },
        required: ["order_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "transfer_to_human",
      description:
        "Hand the call to a human. Use when the product arrived damaged, the customer asks for a person, or the customer accepts your offer of a person because the policies do not cover their question.",
      parameters: {
        type: "object",
        properties: {
          reason: { type: "string", description: "A few words in English, for example: Damaged product" },
          summary: { type: "string", description: "One or two English sentences so the customer need not repeat themselves" },
          order_id: { type: "string", description: "Only if the customer mentioned one" },
        },
        required: ["reason", "summary"],
      },
    },
  },
];

const toAsciiDigits = (s: string) => s.replace(/[०-९]/g, (d) => String("०१२३४५६७८९".indexOf(d)));

/** "ord 103", "ORD103", "103" and "१०३" all become "ORD-103". Anything else is null. */
export function normaliseOrderId(raw: unknown): string | null {
  const text = toAsciiDigits(String(raw ?? "")).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = text.match(/^(?:ORD|ORDER)?(\d{3})$/);
  return match ? `ORD-${match[1]}` : null;
}

export function normalisePhone(raw: unknown): string | null {
  const digits = toAsciiDigits(String(raw ?? "")).replace(/\D/g, "");
  return digits.length === 4 ? digits : null;
}

/** Turn policy windows into plain true/false facts, so the AI never does date maths. */
export function policyFacts(order: Order) {
  const days = order.delivered_days_ago;
  const delivered = order.status === "Delivered" && days !== null;
  return {
    can_cancel: order.status === "Processing",
    can_refuse_at_door: order.status === "Shipped" || order.status === "Out for Delivery",
    return_window_open: delivered && days <= 7,
    damage_report_window_open: delivered && days <= 2,
  };
}

export type ToolResult = { ok: boolean; detail: string; data: Record<string, unknown>; events: TurnEvent[] };

const refuse = (code: string, tell: string): ToolResult => ({
  ok: false,
  detail: code,
  data: { error: code, instruction: tell },
  events: [],
});

type Context = { store: Store; call: Call; customerText: string };

async function saveCall({ store, call }: Context, patch: Partial<Call>) {
  Object.assign(call, patch);
  await store.updateCall(call.id, patch);
}

async function getOrderDetails(ctx: Context, args: Record<string, unknown>): Promise<ToolResult> {
  const { store, call } = ctx;
  if (call.failed_verifications >= MAX_FAILED_VERIFICATIONS) {
    return refuse("TOO_MANY_ATTEMPTS", "Do not try again. Apologise and offer to connect the customer to a person.");
  }
  const orderId = normaliseOrderId(args.order_id);
  const phone = normalisePhone(args.phone_last4);
  if (!orderId) return refuse("INVALID_ORDER_ID", "Ask for the order ID again. It looks like O R D and three digits.");
  if (!phone) return refuse("INVALID_PHONE_DIGITS", "Ask for exactly the last 4 digits of the phone number.");

  const order = await store.getOrder(orderId);
  if (!order || order.phone_last4 !== phone) {
    await saveCall(ctx, { failed_verifications: call.failed_verifications + 1 });
    // The same answer for both cases, so nobody can find out which order IDs exist.
    return refuse("NO_MATCH", "Say the order ID and digits do not match, without saying which is wrong. Ask for both again.");
  }
  if (!call.verified_orders.includes(orderId)) {
    await saveCall(ctx, { verified_orders: [...call.verified_orders, orderId] });
  }
  const { phone_last4: _hidden, delivered_days_ago: _days, ...shareable } = order;
  return { ok: true, detail: `${orderId} verified`, data: { ...shareable, policy: policyFacts(order) }, events: [] };
}

async function cancelOrder(ctx: Context, args: Record<string, unknown>): Promise<ToolResult> {
  const { store, call, customerText } = ctx;
  const orderId = normaliseOrderId(args.order_id);
  if (!orderId) return refuse("INVALID_ORDER_ID", "Ask for the order ID again.");

  // Rule 1: the caller must be verified for this exact order, in this call.
  if (!call.verified_orders.includes(orderId)) {
    return refuse("NOT_VERIFIED", "Ask for the order ID and last 4 phone digits, then use get_order_details first.");
  }
  const order = await store.getOrder(orderId);
  if (!order) return refuse("NOT_FOUND", "Ask for the order ID again.");

  // Rule 2: only a Processing order can be cancelled.
  if (order.status !== "Processing") {
    return refuse("NOT_CANCELLABLE", `The order is ${order.status}, so it cannot be cancelled. Explain the cancellation policy.`);
  }

  // Rule 3: the customer must say a clear yes in a LATER turn than the one we asked in.
  const pending = call.pending_cancel;
  const askedEarlier = pending?.order_id === orderId && pending.turn < call.turn;
  if (!askedEarlier || !isClearYes(customerText)) {
    await saveCall(ctx, { pending_cancel: { order_id: orderId, turn: call.turn } });
    return refuse(
      "CONFIRMATION_REQUIRED",
      `NOT cancelled yet. Ask: do you want to cancel order ${orderId}, ${order.item}? Then wait for a clear yes.`,
    );
  }

  const cancelled = await store.cancelIfProcessing(orderId);
  await saveCall(ctx, { pending_cancel: null });
  if (!cancelled) return refuse("NOT_CANCELLABLE", "The order just left Processing, so it cannot be cancelled.");
  return {
    ok: true,
    detail: `${orderId} cancelled`,
    data: { order_id: orderId, status: "Cancelled" },
    events: [{ type: "orders_changed" }],
  };
}

async function transferToHuman(ctx: Context, args: Record<string, unknown>): Promise<ToolResult> {
  const { store, call } = ctx;
  const asked = normaliseOrderId(args.order_id);
  const verified = asked && call.verified_orders.includes(asked) ? asked : (call.verified_orders.at(-1) ?? null);
  // Show the customer's name only if this caller proved who they are.
  const order = verified ? await store.getOrder(verified) : null;
  const handoff: Handoff = {
    customer: order?.customer ?? "Not verified",
    order_id: order?.order_id ?? (asked ? `${asked} (not verified)` : null),
    reason: String(args.reason || "Customer asked for a person").slice(0, 120),
    summary: String(args.summary || "No summary given.").slice(0, 500),
  };
  await saveCall(ctx, { handoff });
  return {
    ok: true,
    detail: handoff.reason,
    data: { status: "CONNECTING", instruction: "Tell the customer you are connecting them to a person now. Do not ask anything else." },
    events: [{ type: "handoff", handoff }],
  };
}

export async function runTool(name: string, rawArgs: string, ctx: Context): Promise<ToolResult> {
  let args: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawArgs || "{}");
    if (typeof parsed !== "object" || parsed === null) throw new Error("not an object");
    args = parsed as Record<string, unknown>;
  } catch {
    return refuse("BAD_ARGUMENTS", "Ask the customer to repeat the details.");
  }
  const tools: Record<string, typeof getOrderDetails> = {
    get_order_details: getOrderDetails,
    cancel_order: cancelOrder,
    transfer_to_human: transferToHuman,
  };
  if (!Object.hasOwn(tools, name)) return refuse("UNKNOWN_TOOL", "Carry on without this tool.");

  if (!ctx.call.tools_used.includes(name)) await saveCall(ctx, { tools_used: [...ctx.call.tools_used, name] });
  return tools[name](ctx, args);
}

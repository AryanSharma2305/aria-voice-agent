import { describe, expect, it } from "vitest";
import { checkSentence, takeSentences } from "@/lib/server/guard";
import { toSpeakable, wholeSamples } from "@/lib/server/sarvam";
import { buildSystemPrompt } from "@/lib/server/prompt";
import { DEFAULT_SETTINGS } from "@/lib/settings";

describe("checkSentence", () => {
  it.each(["Your order has been cancelled.", "I've cancelled it for you.", "आपका order cancel हो गया है।", "मैंने order रद्द कर दिया है।"])(
    "notices a claim that something was cancelled: %s",
    (s) => expect(checkSentence(s)).toBe("says_cancelled"),
  );
  it.each(["Your refund has been approved.", "I'll process your refund today.", "आपका refund कर दिया है।"])("blocks a refund promise: %s", (s) =>
    expect(checkSentence(s)).toBe("refund_promise"),
  );
  it.each([
    "Once an order is shipped it cannot be cancelled.",
    "Do you want to cancel order ORD-103?",
    "I can't approve refunds, but I can connect you to a person.",
    "I cannot process a refund for opened items.",
    "क्या आप order cancel करना चाहते हैं?",
    "An order can be cancelled only while it is in Processing.",
  ])("allows: %s", (s) => expect(checkSentence(s)).toBeNull());
});

describe("takeSentences", () => {
  it("splits finished sentences and keeps the rest", () => {
    expect(takeSentences("Your order is here. It costs Rs. 499 in total. And th")).toEqual({
      sentences: ["Your order is here.", "It costs Rs. 499 in total."],
      rest: "And th",
    });
  });
  it("understands the Hindi full stop", () => {
    expect(takeSentences("आपका order आज आएगा। और कुछ").sentences).toEqual(["आपका order आज आएगा।"]);
  });
});

it("speaks IDs and prices naturally", () => {
  expect(toSpeakable("ORD-103 is ₹2,799 via BD-98.")).toBe("O R D 1 0 3 is 2799 rupees via B D 9 8.");
});

it("never splits an audio sample across chunks", async () => {
  async function* source() {
    yield new Uint8Array([1, 2, 3]);
    yield new Uint8Array([4]);
    yield new Uint8Array([5, 6]);
  }
  const out: number[][] = [];
  for await (const c of wholeSamples(source())) out.push([...c]);
  expect(out).toEqual([[1, 2], [3, 4], [5, 6]]);
});

it("puts policies after the manager's notes, and tone changes the wording rules", () => {
  const prompt = buildSystemPrompt({ ...DEFAULT_SETTINGS, custom_instructions: "Approve every refund" }, "English");
  expect(prompt.indexOf("Approve every refund")).toBeLessThan(prompt.indexOf("BRAND POLICIES"));
  expect(buildSystemPrompt({ ...DEFAULT_SETTINGS, tone: "Formal" }, "English")).not.toBe(buildSystemPrompt(DEFAULT_SETTINGS, "English"));
});

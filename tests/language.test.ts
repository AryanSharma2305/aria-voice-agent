import { describe, expect, it } from "vitest";
import { detectLanguage, isClearYes } from "@/lib/language";

describe("detectLanguage", () => {
  it.each([
    ["Where is my order?", "English"],
    ["मेरा सामान कब आएगा भाई", "Hindi"],
    ["मेरा order कहाँ है", "Hinglish"],
    ["mera order kahan hai", "Hinglish"],
    ["मेरा नंबर ORD-103 है और सामान चाहिए", "Hindi"],
  ])("%s is %s", (text, expected) => expect(detectLanguage(text, null)).toBe(expected));

  it("keeps the language for short answers", () => {
    expect(detectLanguage("1177", "Hindi")).toBe("Hindi");
    expect(detectLanguage("yes ORD-103", "Hinglish")).toBe("Hinglish");
  });
  it("switches when the customer switches", () => {
    expect(detectLanguage("Can you tell me the return policy", "Hindi")).toBe("English");
  });
});

describe("isClearYes", () => {
  it.each(["yes", "Haan, kar do", "हाँ", "go ahead please", "ठीक है"])("%s is yes", (t) => expect(isClearYes(t)).toBe(true));
  it.each(["no", "yes... no wait", "नहीं", "don’t do it", "what?", "", "mat karo"])("%s is not yes", (t) => expect(isClearYes(t)).toBe(false));
});

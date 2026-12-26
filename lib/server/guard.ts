// Last check on every sentence before it is spoken. The tools already stop wrong
// ACTIONS. This stops wrong PROMISES, such as "your refund is approved".
export type GuardProblem = "says_cancelled" | "refund_promise" | null;

const SAYS_CANCELLED = [
  /\b(?:has been|is now|have|i've|i|successfully|been)\s+(?:successfully\s+)?cancell?ed\b/i,
  /(?:cancel|कैंसल|कैंसिल|रद्द)\s*(?:कर दिया|कर दी|हो गया|हो गई|हो चुका)/i,
];
const PROMISES_REFUND = [
  /\brefund (?:has been|is|was) (?:now )?(?:approved|processed|initiated|confirmed)/i,
  /\b(?:i've|i have|i'll|i will|i can(?!not| not))\s+(?:\w+\s+)?(?:approve|approved|process|processed|issue|issued|give|initiate|initiated|arrange|arranged)\b[^.]{0,25}\brefund/i,
  /(?:refund|रिफंड)\s*(?:approve |process |मंज़ूर |मंजूर )?(?:कर दिया|कर दूँगी|कर दूंगी|कर देती|हो गया|मिल जाएगा)/i,
];

export function checkSentence(sentence: string): GuardProblem {
  if (PROMISES_REFUND.some((p) => p.test(sentence))) return "refund_promise";
  if (SAYS_CANCELLED.some((p) => p.test(sentence))) return "says_cancelled";
  return null;
}

/** Cuts finished sentences off the front of streaming text, so speech can start early. */
export function takeSentences(buffer: string): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let rest = buffer;
  for (;;) {
    // A sentence ends at . ! ? or । followed by a space. "Rs. 50" is not an ending.
    const match = rest.match(/^([\s\S]{8,}?(?<!\b(?:Rs|Mr|Ms|Dr|No))[.!?।]+)\s+/);
    if (!match) return { sentences, rest };
    sentences.push(match[1].trim());
    rest = rest.slice(match[0].length);
  }
}

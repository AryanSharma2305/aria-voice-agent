// Works out whether the customer is speaking English, Hindi or Hinglish.
// The speech-to-text "codemix" mode writes Hindi words in Devanagari and English
// words in Latin letters, so counting the two scripts tells us the answer.
import type { Language } from "@/lib/types";

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

// Common Hindi words typed in English letters, so typed Hinglish is recognised too.
const ROMAN_HINDI = new Set(
  "mera meri mere mujhe kya kahan kahaan kaha hai hain nahi nahin haan karna karo kar do chahiye aap aapka ka ki ke ko se kab kaise bhai ji batao bataiye wala abhi aur toh yeh woh hua gaya raha rahi".split(" "),
);

// "Please speak in Hindi" is an English sentence, but the customer wants Hindi.
const ASKS_FOR = /\b(?:speak|talk|reply|answer|continue|baat|bolo|boliye|बात|बोलो|बोलिए)\b.{0,20}\b(english|hindi|hinglish)\b|\b(english|hindi|hinglish)\b.{0,12}(?:please|में|mein|बोल|बात|bol|baat)/i;

// People often say order details in English in the middle of a Hindi call.
const DETAIL_WORDS = /\b(?:order|id|number|phone|mobile|last|digits?|is|my|the|it's|zero|one|two|three|four|five|six|seven|eight|nine)\b/gi;

export function detectLanguage(text: string, previous: Language | null): Language {
  const asked = text.match(ASKS_FOR);
  if (asked) return ({ english: "English", hindi: "Hindi", hinglish: "Hinglish" } as const)[(asked[1] ?? asked[2]).toLowerCase() as "english"];
  if (previous && /\d/.test(text) && words(text.replace(/\bORD\b/gi, " ").replace(DETAIL_WORDS, " ")).length === 0) return previous;

  const all = words(text.replace(/\bORD\b[\s-]*\d*/gi, " "));
  const hindi = all.filter((w) => /\p{Script=Devanagari}/u.test(w)).length;
  const romanHindi = all.filter((w) => ROMAN_HINDI.has(w)).length;
  const english = all.length - hindi - romanHindi;

  // "Yes", "1177" or "ORD-103" says nothing about language, so keep the current one.
  if (all.length < 3 && previous) return previous;
  if (hindi === 0 && romanHindi < 2) return "English";
  if (romanHindi >= 2) return "Hinglish";
  return english / all.length >= 0.15 ? "Hinglish" : "Hindi";
}

// "Clear yes" check used before a cancellation. Any "no" word makes it unclear.
const YES = new Set(
  "yes yeah yep yup sure ok okay confirm confirmed correct proceed definitely absolutely haan han haa ji bilkul theek sahi हाँ हां हा जी बिल्कुल बिलकुल ठीक सही यस ओके कन्फर्म श्योर".split(" "),
);
const YES_PHRASES = /go ahead|do it|please cancel|cancel it|kar do|kar dijiye|kar dijie|cancel kar|कर दो|कर दीजिए|कर दीजिये|कर दें/i;
const NO = new Set(
  "no nope not don't dont never wait stop nahi nahin mat ruko rukiye नहीं नही मत रुको रुकिए रुकिये नो".split(" "),
);

export function isClearYes(text: string): boolean {
  const all = text.toLowerCase().replace(/’/g, "'").match(/[\p{L}\p{M}']+/gu) ?? [];
  if (all.some((w) => NO.has(w))) return false;
  return all.some((w) => YES.has(w)) || YES_PHRASES.test(text);
}

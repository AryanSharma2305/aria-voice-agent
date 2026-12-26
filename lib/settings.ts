// The control panel's settings. Used by the panel (browser) and checked again on the server.
import { z } from "zod";

export const VOICES = [
  { id: "ishita_enhi_customer", name: "Ishita", note: "Calm and clear" },
  { id: "simran_enhi_customer", name: "Simran", note: "Bright and friendly" },
  { id: "shalini_enhi_customer", name: "Shalini", note: "Soft and steady" },
] as const;

export const TONES = ["Friendly", "Formal", "Empathetic"] as const;
export const LANGUAGES = ["Auto-detect", "English", "Hindi", "Hinglish"] as const;
export const REPLY_LENGTHS = ["Short", "Detailed"] as const;

export const settingsSchema = z.object({
  speed: z.number().min(0.7).max(1.3),
  tone: z.enum(TONES),
  voice: z.enum(VOICES.map((v) => v.id) as [string, ...string[]]),
  language: z.enum(LANGUAGES),
  reply_length: z.enum(REPLY_LENGTHS),
  custom_instructions: z.string().max(500),
});

export type Settings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: Settings = {
  speed: 1,
  tone: "Friendly",
  voice: "ishita_enhi_customer",
  language: "Auto-detect",
  reply_length: "Short",
  custom_instructions: "",
};

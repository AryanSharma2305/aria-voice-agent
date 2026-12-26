"use client";
import { useRef, useState } from "react";
import { Player } from "@/lib/client/player";
import { DEFAULT_SETTINGS, LANGUAGES, REPLY_LENGTHS, TONES, VOICES, type Settings } from "@/lib/settings";

type Props = { settings: Settings; onChange: (s: Settings) => void; inCall: boolean };

function Choices<T extends string>(props: { label: string; options: readonly T[]; value: T; onPick: (v: T) => void }) {
  return (
    <fieldset className="field">
      <legend>{props.label}</legend>
      <div className="choices">
        {props.options.map((option) => (
          <label key={option}>
            <input type="radio" name={props.label} checked={option === props.value} onChange={() => props.onPick(option)} />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function toBase64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}

export function ControlPanel({ settings, onChange, inCall }: Props) {
  const set = (patch: Partial<Settings>) => onChange({ ...settings, ...patch });
  const player = useRef<Player | null>(null);
  const [loading, setLoading] = useState("");
  const [error, setError] = useState("");

  async function preview(voice: string) {
    setLoading(voice);
    setError("");
    try {
      player.current ??= new Player();
      player.current.clear();
      await player.current.unlock();
      const response = await fetch(`/api/preview?voice=${voice}&speed=${settings.speed}`);
      if (!response.ok) throw new Error((await response.json()).error);
      player.current.add(toBase64(new Uint8Array(await response.arrayBuffer())));
    } catch (e) {
      setError(e instanceof TypeError ? "Cannot reach the server." : (e as Error).message);
    }
    setLoading("");
  }

  return (
    <section className="card panel" aria-label="Voice control panel">
      <header>
        <h2>How Aria speaks</h2>
        <button className="link" onClick={() => onChange(DEFAULT_SETTINGS)}>Reset to default</button>
      </header>
      <p className={inCall ? "hint live" : "hint"}>
        {inCall ? "Every change applies from Aria's next reply." : "Saved in this browser. You can also change these during a call."}
      </p>

      <label className="field">
        <span className="row">Speed <b>{settings.speed.toFixed(2)}x</b></span>
        <input type="range" min={0.7} max={1.3} step={0.05} value={settings.speed} onChange={(e) => set({ speed: Number(e.target.value) })} />
        <span className="row small"><span>Slower</span><span>Faster</span></span>
      </label>

      <Choices label="Tone" options={TONES} value={settings.tone} onPick={(tone) => set({ tone })} />

      <fieldset className="field">
        <legend>Voice</legend>
        {VOICES.map((v) => (
          <div className="voice" key={v.id}>
            <label>
              <input type="radio" name="voice" checked={settings.voice === v.id} onChange={() => set({ voice: v.id })} />
              <span><b>{v.name}</b> <small>{v.note}</small></span>
            </label>
            <button onClick={() => preview(v.id)} disabled={inCall || loading !== ""} aria-label={`Preview ${v.name}`} title={inCall ? "Previews are off during a call" : undefined}>
              {loading === v.id ? "Loading" : "Preview"}
            </button>
          </div>
        ))}
        {error && <p className="error-text" role="alert">{error}</p>}
      </fieldset>

      <Choices label="Language" options={LANGUAGES} value={settings.language} onPick={(language) => set({ language })} />
      <Choices label="Reply length" options={REPLY_LENGTHS} value={settings.reply_length} onPick={(reply_length) => set({ reply_length })} />

      <label className="field">
        Custom instructions
        <textarea
          rows={4}
          maxLength={500}
          value={settings.custom_instructions}
          placeholder="Tell customers about this week's offer, 10% off orders above ₹999."
          onChange={(e) => set({ custom_instructions: e.target.value })}
        />
        <span className="small">Brand policies always win over these notes.</span>
      </label>
    </section>
  );
}

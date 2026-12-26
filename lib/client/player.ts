// Plays Aria's audio as it streams in, and knows exactly how much has been heard.
const SAMPLE_RATE = 24_000;

type Sentence = { text: string; start: number; end: number };

export class Player {
  private context = new AudioContext();
  private sources = new Set<AudioBufferSourceNode>();
  private nextStart = 0; // when the next piece should begin, on the audio clock
  private sentences: Sentence[] = [];

  /** Browsers only allow sound after a click, so call this from the Start button. */
  unlock = () => this.context.resume();

  beginSentence(text: string) {
    const at = Math.max(this.nextStart, this.context.currentTime);
    this.sentences.push({ text, start: at, end: at });
  }

  /** Adds audio to the end of the queue. Returns the delay in ms until it is heard. */
  add(base64: string): number {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const samples = new Int16Array(bytes.buffer);
    const buffer = this.context.createBuffer(1, samples.length, SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768;

    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    source.onended = () => this.sources.delete(source);
    this.sources.add(source);

    const start = Math.max(this.nextStart, this.context.currentTime + 0.03);
    source.start(start);
    this.nextStart = start + buffer.duration;
    const sentence = this.sentences.at(-1);
    if (sentence) {
      if (sentence.end === sentence.start) sentence.start = start;
      sentence.end = this.nextStart;
    }
    return (start - this.context.currentTime + (this.context.outputLatency || 0)) * 1000;
  }

  /** Pausing keeps the queue, so a cough only holds Aria for a moment. */
  pause = () => this.context.suspend();
  resume = () => this.context.resume();

  get finished() {
    return this.context.currentTime >= this.nextStart;
  }

  /** The sentences that were at least half played before now. */
  heard(): string {
    const now = this.context.currentTime;
    return this.sentences.filter((s) => s.end > s.start && now >= (s.start + s.end) / 2).map((s) => s.text).join(" ");
  }

  clear() {
    for (const s of this.sources) {
      s.onended = null;
      s.stop();
    }
    this.sources.clear();
    this.sentences = [];
    this.nextStart = 0;
  }

  close() {
    this.clear();
    void this.context.close();
  }
}

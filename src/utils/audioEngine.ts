import type { VoicePresetId } from '../shared/types.ts';

function splitSpeechChunks(text: string, maxLen = 170): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxLen) return [cleaned];

  const sentences = cleaned.split(/(?<=[.!?؟،\n])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const part of sentences) {
    if (!part) continue;
    if (part.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      const words = part.split(' ');
      let buf = '';
      for (const w of words) {
        if ((buf + ' ' + w).trim().length > maxLen && buf) {
          chunks.push(buf.trim());
          buf = w;
        } else {
          buf = buf ? `${buf} ${w}` : w;
        }
      }
      if (buf) chunks.push(buf.trim());
      continue;
    }

    if ((current + ' ' + part).trim().length > maxLen && current) {
      chunks.push(current.trim());
      current = part;
    } else {
      current = current ? `${current} ${part}` : part;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function hasRiffHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 // F
  );
}

export class RobotAudioEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private dataArray: Uint8Array<ArrayBuffer> | null = null;
  private currentSource: AudioBufferSourceNode | null = null;
  private scheduledSources: Set<AudioBufferSourceNode> = new Set();
  private nextStartTime = 0;
  private rafId = 0;
  private isPlayingFlag = false;
  private playbackToken = 0;
  private onSpeakingChange?: (speaking: boolean) => void;
  private mouthLevelRef: { current: number };

  constructor(
    mouthLevelRef: { current: number },
    onSpeakingChange?: (speaking: boolean) => void,
  ) {
    this.mouthLevelRef = mouthLevelRef;
    this.onSpeakingChange = onSpeakingChange;
  }

  private ensureContext(sampleRate = 24000): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      try {
        this.ctx = new AudioCtx({ sampleRate });
      } catch {
        this.ctx = new AudioCtx();
      }
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.45;
      this.analyser.connect(this.ctx.destination);
      const buf = new ArrayBuffer(this.analyser.frequencyBinCount);
      this.dataArray = new Uint8Array(buf);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  /**
   * Call synchronously inside user click/submit/mic events to unlock Web Audio on iOS/Android.
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      const ctx = this.ensureContext(24000);
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      // Touch an empty 1-sample silent buffer so Safari considers audio unlocked for this page
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Non-fatal in headless or restricted contexts
    }
  }

  private startLipSyncMeter() {
    cancelAnimationFrame(this.rafId);
    const update = () => {
      if (!this.isPlayingFlag || !this.analyser || !this.dataArray) {
        this.mouthLevelRef.current = 0;
        return;
      }
      this.analyser.getByteTimeDomainData(this.dataArray);
      let sum = 0;
      for (let i = 0; i < this.dataArray.length; i++) {
        const v = (this.dataArray[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / this.dataArray.length);
      this.mouthLevelRef.current = Math.min(1, rms * 4.5);
      this.rafId = requestAnimationFrame(update);
    };
    this.rafId = requestAnimationFrame(update);
  }

  private setSpeaking(active: boolean) {
    if (this.isPlayingFlag === active) return;
    this.isPlayingFlag = active;
    this.onSpeakingChange?.(active);
    if (active) {
      this.startLipSyncMeter();
    } else {
      cancelAnimationFrame(this.rafId);
      this.mouthLevelRef.current = 0;
    }
  }

  public stop() {
    this.playbackToken += 1;
    if (this.currentSource) {
      try {
        this.currentSource.onended = null;
        this.currentSource.stop();
      } catch {
        // Ignore already stopped
      }
      this.currentSource = null;
    }
    for (const src of this.scheduledSources) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // Ignore already stopped
      }
    }
    this.scheduledSources.clear();
    this.nextStartTime = 0;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.setSpeaking(false);
  }

  public dispose() {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
    this.analyser = null;
    this.dataArray = null;
  }

  public async playWavBase64(
    base64Audio: string,
    options?: { rate?: number; pitch?: number; baselinePitch?: number; mimeType?: string },
  ): Promise<void> {
    this.stop();
    const myToken = this.playbackToken;
    const ctx = this.ensureContext(24000);
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (myToken !== this.playbackToken) return;

    const binary = atob(base64Audio);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    let audioBuffer: AudioBuffer;
    const declaredMime = (options?.mimeType ?? '').toLowerCase();
    const looksLikePcm =
      declaredMime.includes('audio/pcm') ||
      declaredMime.includes('audio/l16') ||
      !hasRiffHeader(bytes);

    if (looksLikePcm && !declaredMime.includes('mpeg') && !declaredMime.includes('ogg')) {
      const sampleCount = Math.floor(bytes.byteLength / 2);
      const int16 = new Int16Array(bytes.buffer, 0, sampleCount);
      const float32 = new Float32Array(sampleCount);
      for (let i = 0; i < sampleCount; i++) {
        float32[i] = int16[i] / 32768;
      }
      audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.getChannelData(0).set(float32);
    } else {
      audioBuffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
    }

    if (myToken !== this.playbackToken) return;

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    if (options?.rate) {
      source.playbackRate.value = Math.max(0.7, Math.min(1.5, options.rate));
    }

    // Preserve natural Gemini neural voice timbre at preset defaults;
    // only apply gentle detune when the user explicitly shifts pitch away from the preset baseline.
    const baseline = options?.baselinePitch ?? 1.0;
    const userPitch = options?.pitch ?? baseline;
    const relativePitch = userPitch / Math.max(0.5, baseline);
    if (Math.abs(relativePitch - 1) > 0.03) {
      const semitones = Math.log2(Math.max(0.75, Math.min(1.4, relativePitch))) * 12;
      source.detune.value = Math.max(-250, Math.min(250, semitones * 35));
    }

    source.connect(this.analyser!);
    this.currentSource = source;
    this.setSpeaking(true);

    return new Promise((resolve) => {
      source.onended = () => {
        if (this.currentSource === source) {
          this.currentSource = null;
          if (myToken === this.playbackToken) {
            this.setSpeaking(false);
          }
        }
        resolve();
      };
      source.start(0);
    });
  }

  public enqueuePcm24k(base64Pcm: string, rate = 1.0) {
    const myToken = this.playbackToken;
    const ctx = this.ensureContext(24000);
    const binary = atob(base64Pcm);
    const byteLen = binary.length;
    const bytes = new Uint8Array(byteLen);
    for (let i = 0; i < byteLen; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const sampleCount = Math.floor(bytes.byteLength / 2);
    const int16 = new Int16Array(bytes.buffer, 0, sampleCount);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      float32[i] = int16[i] / 32768;
    }

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = Math.max(0.75, Math.min(1.45, rate));
    source.connect(this.analyser!);

    const now = ctx.currentTime;
    if (this.nextStartTime < now + 0.02) {
      this.nextStartTime = now + 0.03;
    }
    const startAt = this.nextStartTime;
    this.nextStartTime += buffer.duration / source.playbackRate.value;

    this.scheduledSources.add(source);
    this.setSpeaking(true);

    source.onended = () => {
      this.scheduledSources.delete(source);
      if (myToken === this.playbackToken && this.scheduledSources.size === 0 && !this.currentSource) {
        this.setSpeaking(false);
      }
    };

    source.start(startAt);
  }

  private async resolveBrowserVoices(): Promise<SpeechSynthesisVoice[]> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const existing = window.speechSynthesis.getVoices();
    if (existing.length > 0) return existing;

    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.speechSynthesis.removeEventListener?.('voiceschanged', done);
        resolve(window.speechSynthesis.getVoices());
      };
      window.speechSynthesis.addEventListener?.('voiceschanged', done, { once: true });
      window.setTimeout(done, 250);
    });
  }

  private pickBestVoice(
    voices: SpeechSynthesisVoice[],
    lang: string,
    voicePreset?: VoicePresetId,
  ): SpeechSynthesisVoice | null {
    if (voices.length === 0) return null;
    const normalizedLang = lang.toLowerCase();
    const primaryLang = normalizedLang.split('-')[0];

    const matchingVoices = voices.filter((v) => v.lang.toLowerCase() === normalizedLang);
    const prefixVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(primaryLang));
    const pool = matchingVoices.length > 0 ? matchingVoices : prefixVoices;
    if (pool.length === 0) return null;

    const wantsFemale = voicePreset === 'woman' || voicePreset === 'child_girl';
    const wantsMale =
      voicePreset === 'man' || voicePreset === 'radio' || voicePreset === 'formal';

    if (wantsFemale) {
      const fem = pool.find((v) =>
        /female|woman|girl|zeina|laila|salma|mariam|hoda|rana|samantha|victoria|zira|karen/i.test(
          v.name,
        ),
      );
      if (fem) return fem;
    } else if (wantsMale) {
      const male = pool.find((v) =>
        /male|man|maged|tarik|naayf|hamza|daniel|david|alex|mark/i.test(v.name),
      );
      if (male) return male;
    }

    return pool.find((v) => !v.localService) ?? pool[0];
  }

  public async speakBrowserFallback(
    text: string,
    lang: string,
    rate = 1.0,
    pitch = 1.1,
    voicePreset?: VoicePresetId,
  ): Promise<void> {
    this.stop();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }

    const myToken = this.playbackToken;
    const chunks = splitSpeechChunks(text, 170);
    if (chunks.length === 0) return;

    const voices = await this.resolveBrowserVoices();
    if (myToken !== this.playbackToken) return;

    const selectedVoice = this.pickBestVoice(voices, lang, voicePreset);
    let simTimer = 0;

    const clearSim = () => {
      if (simTimer) {
        clearInterval(simTimer);
        simTimer = 0;
      }
    };

    this.setSpeaking(true);
    simTimer = window.setInterval(() => {
      if (myToken !== this.playbackToken) {
        clearSim();
        return;
      }
      this.mouthLevelRef.current = 0.25 + Math.random() * 0.55;
    }, 70);

    try {
      for (const chunk of chunks) {
        if (myToken !== this.playbackToken) break;
        await new Promise<void>((resolve) => {
          const utter = new SpeechSynthesisUtterance(chunk);
          utter.lang = selectedVoice?.lang || lang;
          if (selectedVoice) utter.voice = selectedVoice;
          utter.rate = Math.max(0.7, Math.min(1.6, rate));
          utter.pitch = Math.max(0.7, Math.min(1.6, pitch));

          let finished = false;
          const finish = () => {
            if (finished) return;
            finished = true;
            window.clearTimeout(safetyTimer);
            resolve();
          };
          const safetyTimer = window.setTimeout(finish, 18_000);
          utter.onend = finish;
          utter.onerror = finish;
          window.speechSynthesis.speak(utter);
        });
      }
    } finally {
      clearSim();
      if (myToken === this.playbackToken) {
        this.setSpeaking(false);
      }
    }
  }
}

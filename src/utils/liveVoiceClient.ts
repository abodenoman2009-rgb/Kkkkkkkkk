import type { DialectCode, SpeechTone, VoicePresetId } from '../shared/types.ts';
import type { RobotAudioEngine } from './audioEngine.ts';

export interface LiveSessionCallbacks {
  onReady?: () => void;
  onInputTranscript?: (text: string) => void;
  onOutputTranscript?: (text: string) => void;
  onInterrupted?: () => void;
  onTurnComplete?: () => void;
  onError?: (err: string) => void;
  onClose?: () => void;
}

function downsampleTo16k(input: Float32Array, inputRate: number): Float32Array {
  if (inputRate === 16000 || inputRate <= 0) return input;
  const ratio = inputRate / 16000;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const nextIdx = Math.min(idx + 1, input.length - 1);
    out[i] = input[idx] * (1 - frac) + input[nextIdx] * frac;
  }
  return out;
}

function floatTo16BitPcmBase64(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export class LiveVoiceClient {
  private ws: WebSocket | null = null;
  private micCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private connectTimer: ReturnType<typeof setTimeout> | null = null;
  private audioEngine: RobotAudioEngine;
  private speechRate = 1.0;

  constructor(audioEngine: RobotAudioEngine) {
    this.audioEngine = audioEngine;
  }

  public async connect(
    params: {
      voicePreset: VoicePresetId;
      dialectCode: DialectCode;
      speechTone: SpeechTone;
      languageCode: string;
      speechRate: number;
    },
    callbacks: LiveSessionCallbacks,
  ) {
    this.disconnect();
    this.speechRate = params.speechRate;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser context.');
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams({
      voice: params.voicePreset,
      dialect: params.dialectCode,
      tone: params.speechTone,
      lang: params.languageCode,
    });

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    this.micStream = stream;

    const ws = new WebSocket(`${proto}//${window.location.host}/ws/live?${qs.toString()}`);
    this.ws = ws;

    this.connectTimer = setTimeout(() => {
      if (this.ws === ws && ws.readyState === WebSocket.CONNECTING) {
        this.disconnect();
        callbacks.onError?.('انتهت مهلة الاتصال بخدمة الصوت المباشر.');
        callbacks.onClose?.();
      }
    }, 8000);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          turnComplete?: boolean;
          error?: string;
          closed?: boolean;
        };

        if (msg.ready) callbacks.onReady?.();
        if (msg.inputTranscript) callbacks.onInputTranscript?.(msg.inputTranscript);
        if (msg.outputTranscript) callbacks.onOutputTranscript?.(msg.outputTranscript);
        if (msg.audio) {
          this.audioEngine.enqueuePcm24k(msg.audio, this.speechRate);
        }
        if (msg.interrupted) {
          this.audioEngine.stop();
          callbacks.onInterrupted?.();
        }
        if (msg.turnComplete) callbacks.onTurnComplete?.();
        if (msg.error) callbacks.onError?.(msg.error);
        if (msg.closed) {
          this.disconnect();
          callbacks.onClose?.();
        }
      } catch {
        // Ignore malformed message
      }
    };

    ws.onerror = () => {
      this.disconnect();
      callbacks.onError?.('تعذر الحفاظ على اتصال الصوت المباشر.');
      callbacks.onClose?.();
    };

    ws.onclose = () => {
      this.disconnect();
      callbacks.onClose?.();
    };

    ws.onopen = () => {
      if (this.connectTimer) {
        clearTimeout(this.connectTimer);
        this.connectTimer = null;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      let micCtx: AudioContext;
      try {
        micCtx = new AudioCtx({ sampleRate: 16000 });
      } catch {
        micCtx = new AudioCtx();
      }
      this.micCtx = micCtx;
      if (micCtx.state === 'suspended') {
        void micCtx.resume();
      }
      const source = micCtx.createMediaStreamSource(stream);
      this.sourceNode = source;
      const processor = micCtx.createScriptProcessor(4096, 1, 1);
      this.processor = processor;

      processor.onaudioprocess = (e) => {
        if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
        const rawSamples = e.inputBuffer.getChannelData(0);
        const pcm16k = downsampleTo16k(rawSamples, micCtx.sampleRate);
        const pcmBase64 = floatTo16BitPcmBase64(pcm16k);
        this.ws.send(JSON.stringify({ audio: pcmBase64 }));
      };

      source.connect(processor);
      processor.connect(micCtx.destination);
    };
  }

  public disconnect() {
    if (this.connectTimer) {
      clearTimeout(this.connectTimer);
      this.connectTimer = null;
    }
    if (this.processor) {
      this.processor.disconnect();
      this.processor.onaudioprocess = null;
      this.processor = null;
    }
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.micCtx && this.micCtx.state !== 'closed') {
      void this.micCtx.close().catch(() => {});
      this.micCtx = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.ws) {
      const prevWs = this.ws;
      this.ws = null;
      prevWs.onopen = null;
      prevWs.onmessage = null;
      prevWs.onerror = null;
      prevWs.onclose = null;
      try {
        prevWs.close();
      } catch {
        // Ignore
      }
    }
  }
}

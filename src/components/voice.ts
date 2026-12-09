"use client";

/**
 * Browser voice: speech-to-text (Web Speech API) and text-to-speech (speechSynthesis).
 * Works in Chrome / Edge without any key. Each AI agent gets its own consistent voice.
 */

type SR = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

function recognitionCtor(): (new () => SR) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function canListen() {
  return !!recognitionCtor();
}

export function canSpeak() {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

/**
 * Listens once and hands back ONE final sentence. Some browsers fire a result event for every
 * word ("I", "I need", "I need to"...), so we only deliver once: on the first final result,
 * or when the mic stops. Call the returned stop() to cancel.
 */
export function listenOnce(onText: (t: string) => void, onEnd: (err?: string) => void) {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    onEnd("Voice input isn't supported in this browser. Try Chrome or Edge.");
    return () => {};
  }
  const r = new Ctor();
  r.lang = navigator.language || "en-US";
  r.interimResults = false;
  r.continuous = false;
  let latest = "";
  let delivered = false;
  let ended = false;
  const deliver = () => {
    if (delivered) return;
    delivered = true;
    const t = latest.trim();
    if (t) onText(t);
  };
  const finish = (err?: string) => {
    if (ended) return;
    ended = true;
    onEnd(err);
  };
  r.onresult = (e) => {
    const list = Array.from(e.results) as unknown as ({ isFinal?: boolean } & ArrayLike<{ transcript: string }>)[];
    latest = list.map((x) => x[0]?.transcript || "").join(" ");
    if (list.some((x) => x.isFinal)) {
      deliver();
      try { r.stop(); } catch { /* ignore */ }
    }
  };
  r.onerror = (e) => {
    delivered = true; // never act on a half-heard sentence after an error
    finish(e.error === "not-allowed" ? "Microphone permission was blocked." : e.error === "no-speech" ? "Didn't catch that. Try again." : e.error === "aborted" ? undefined : `Voice error: ${e.error}`);
  };
  r.onend = () => {
    deliver();
    finish();
  };
  try {
    r.start();
  } catch {
    finish("Couldn't start the microphone.");
  }
  return () => {
    delivered = true;
    try { r.abort ? r.abort() : r.stop(); } catch { /* ignore */ }
    finish();
  };
}

function voices(): SpeechSynthesisVoice[] {
  if (!canSpeak()) return [];
  const all = window.speechSynthesis.getVoices();
  const en = all.filter((v) => /^en/i.test(v.lang));
  return en.length ? en : all;
}

function hash(s: string) {
  return Math.abs(s.split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7));
}

/** Speaks text. `voiceKey` keeps a stable voice per agent. Returns a promise that resolves when done. */
export function speak(text: string, voiceKey = "jarvis"): Promise<void> {
  return new Promise((resolve) => {
    if (!canSpeak() || !text.trim()) return resolve();
    const u = new SpeechSynthesisUtterance(text.replace(/[*_#`>|]/g, "").replace(/\[S\d+\]/g, "").slice(0, 1200));
    const vs = voices();
    if (vs.length) u.voice = vs[hash(voiceKey) % vs.length];
    u.rate = 1.04;
    u.pitch = voiceKey === "jarvis" ? 0.9 : 0.85 + (hash(voiceKey) % 30) / 100;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}

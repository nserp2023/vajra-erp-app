const STORAGE_KEY = 'vajra_kb_sound_volume';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function getKeySoundVolume(): number {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return 0.65; // Crisp default volume
    const n = Number(raw);
    if (!Number.isFinite(n)) return 0.65;
    return Math.min(1, Math.max(0, n));
  } catch {
    return 0.65;
  }
}

export function setKeySoundVolume(vol: number) {
  const clamped = Math.min(1, Math.max(0, vol));
  try {
    localStorage.setItem(STORAGE_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
}

/**
 * Zero-latency Web Audio tactile click synthesizer for the Built-in POS Keyboard & Numpad.
 * Completely offline, <1ms latency, works across Android WebView (including Oppo A5s), Chrome, iOS Safari & PC.
 */
export function playKeySound(kind: 'key' | 'back' | 'enter' = 'key', volumeOverride?: number) {
  const vol = volumeOverride !== undefined ? volumeOverride : getKeySoundVolume();
  if (vol <= 0.01) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    if (kind === 'enter') {
      // Crisp, pleasant POS confirmation double-tone
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(860, now);
      osc.frequency.exponentialRampToValueAtTime(1340, now + 0.032);
      const peak = Math.min(0.42, vol * 0.42);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (kind === 'back') {
      // Soft low mechanical thock for Backspace / Clear
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(320, now + 0.022);
      const peak = Math.min(0.35, vol * 0.35);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.032);
    } else {
      // Crisp soft tactile click for letters & digits
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1250, now);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.016);
      const peak = Math.min(0.32, vol * 0.32);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.026);
    }
  } catch {
    // ignore audio glitches
  }
}

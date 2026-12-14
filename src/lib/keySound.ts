const STORAGE_KEY = 'vajra_kb_sound_volume';

let audioCtx: AudioContext | null = null;
let cachedVolume: number | null = null;
let lastKeySoundMs = 0;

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
  if (cachedVolume !== null) return cachedVolume;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      cachedVolume = 0.65;
      return cachedVolume;
    }
    const n = Number(raw);
    cachedVolume = Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.65;
    return cachedVolume;
  } catch {
    cachedVolume = 0.65;
    return cachedVolume;
  }
}

export function setKeySoundVolume(vol: number) {
  const clamped = Math.min(1, Math.max(0, vol));
  cachedVolume = clamped;
  try {
    localStorage.setItem(STORAGE_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
}

/**
 * Zero-latency Web Audio tactile click synthesizer for the Built-in POS Keyboard & Numpad.
 * Completely offline, in-memory cached volume (0 localStorage I/O per tap), and burst-throttled
 * so rapid multi-thumb typing NEVER lags or drops keys on older Android phones.
 */
export function playKeySound(kind: 'key' | 'back' | 'enter' | 'tap' | 'success' = 'key', volumeOverride?: number) {
  const vol = volumeOverride !== undefined ? volumeOverride : getKeySoundVolume();
  if (vol <= 0.01) return;

  // Throttle overlapping ultra-fast key clicks (<28ms apart) so AudioContext never stutters rapid bursts
  if (kind === 'key' || kind === 'back') {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - lastKeySoundMs < 28) return;
    lastKeySoundMs = nowMs;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;

    if (kind === 'success') {
      // Pleasant celebratory POS double-chime for Approve / Accept / Save Bill
      const notes = [880, 1318.5];
      notes.forEach((freq, idx) => {
        const t0 = now + idx * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        const peak = Math.min(0.42, vol * 0.42);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(peak, t0 + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.12);
      });
      return;
    }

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
    } else if (kind === 'tap') {
      // Clean subtle tactile click for app action buttons (Approve, Accept, Nav, Save, etc.)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1080, now);
      osc.frequency.exponentialRampToValueAtTime(540, now + 0.015);
      const peak = Math.min(0.28, vol * 0.28);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.002);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.026);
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

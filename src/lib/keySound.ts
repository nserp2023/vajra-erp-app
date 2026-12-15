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
 * Triggers a realistic single metallic coin impact ("ting!") using 3 inharmonic
 * metallic coin partials (1.0x, 1.54x, 2.27x) with an instant 1.5ms attack and
 * shimmering exponential ring decay. Zero external files, <1ms latency, 100% offline.
 */
function triggerCoinPing(
  ctx: AudioContext,
  startTime: number,
  baseFreq: number,
  peakGain: number,
  decaySec: number
) {
  const partials: [number, number, number][] = [
    [1.0, 1.0, decaySec],
    [1.54, 0.52, decaySec * 0.82],
    [2.27, 0.24, decaySec * 0.58],
  ];

  for (let i = 0; i < partials.length; i++) {
    const [ratio, relGain, pDecay] = partials[i];
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * ratio, startTime);

    const gPeak = Math.max(0.0005, peakGain * relGain);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gPeak, startTime + 0.0018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + pDecay);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + pDecay + 0.008);
  }
}

/**
 * Zero-latency Web Audio Metallic Coin-Drop Sound Synthesizer for the Built-in POS Keyboard & Numpad.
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
      // Celebratory 3-coin metallic drop cascade for Approve / Accept / Save Bill
      const peak = Math.min(0.28, vol * 0.28);
      triggerCoinPing(ctx, now, 2480, peak * 0.85, 0.11);
      triggerCoinPing(ctx, now + 0.048, 3120, peak * 0.92, 0.12);
      triggerCoinPing(ctx, now + 0.096, 3950, peak, 0.18);
      return;
    }

    if (kind === 'enter') {
      // Bright double-coin drop chime ("ting-TING!") for ENTER / GO
      const peak = Math.min(0.28, vol * 0.28);
      triggerCoinPing(ctx, now, 2470, peak * 0.85, 0.09);
      triggerCoinPing(ctx, now + 0.046, 3300, peak, 0.15);
      return;
    }

    if (kind === 'back') {
      // Slightly heavier lower metallic coin clink for Backspace / Clear
      const peak = Math.min(0.24, vol * 0.24);
      triggerCoinPing(ctx, now, 1780, peak, 0.075);
      return;
    }

    if (kind === 'tap') {
      // Crisp single metallic coin "ting" for app action buttons (Approve, Accept, Nav, etc.)
      const peak = Math.min(0.22, vol * 0.22);
      triggerCoinPing(ctx, now, 2860, peak, 0.085);
      return;
    }

    // Default 'key': Realistic rupee coin drop ("tink-ting!") with subtle natural pitch variation + micro-bounce
    const jitter = 0.97 + Math.random() * 0.06;
    const peak = Math.min(0.24, vol * 0.24);
    triggerCoinPing(ctx, now, 2600 * jitter, peak, 0.09);
    triggerCoinPing(ctx, now + 0.026, 2740 * jitter, peak * 0.44, 0.07);
  } catch {
    // ignore audio glitches
  }
}

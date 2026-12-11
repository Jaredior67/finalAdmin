const SOUND_PREF_KEY = 'fixit_sound_effects_v1';

let sharedAudioCtx = null;
let unlockListenersAttached = false;
let soundEnabledCache = null;
let lastIncomingPlayAt = 0;

const readStoredSoundPref = () => {
  if (soundEnabledCache !== null) return soundEnabledCache;
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(SOUND_PREF_KEY);
      if (raw === '0' || raw === 'false') {
        soundEnabledCache = false;
        return false;
      }
      if (raw === '1' || raw === 'true') {
        soundEnabledCache = true;
        return true;
      }
    }
  } catch {
    // ignore storage errors
  }
  return true;
};

export const isSoundEnabled = () => readStoredSoundPref();

export const setSoundEnabled = (enabled) => {
  const next = Boolean(enabled);
  soundEnabledCache = next;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(SOUND_PREF_KEY, next ? '1' : '0');
    }
  } catch {
    // ignore storage errors
  }
  return next;
};

const getAudioContext = () => {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
};

const unlockAudio = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
};

export const initSoundUnlock = () => {
  if (typeof window === 'undefined' || unlockListenersAttached) return;
  unlockListenersAttached = true;

  const handleFirstGesture = () => {
    unlockAudio();
    if (sharedAudioCtx && sharedAudioCtx.state === 'running') {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('touchstart', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    }
  };

  window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
  window.addEventListener('touchstart', handleFirstGesture, { passive: true });
  window.addEventListener('keydown', handleFirstGesture, { passive: true });
};

const triggerHaptic = (kind) => {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    if (typeof document !== 'undefined' && document.documentElement?.dataset?.reducedMotion === 'true') {
      return;
    }
    if (kind === 'urgent') {
      navigator.vibrate([25, 40, 25]);
    } else if (kind === 'notification' || kind === 'message') {
      navigator.vibrate(25);
    }
  } catch {
    // ignore unsupported vibrate calls
  }
};

const TONE_PRESETS = {
  notification: [
    { freq: 587.33, start: 0, duration: 0.14, gain: 0.11, type: 'sine' },
    { freq: 880.0, start: 0.09, duration: 0.19, gain: 0.11, type: 'sine' },
  ],
  message: [
    { freq: 523.25, start: 0, duration: 0.10, gain: 0.10, type: 'sine' },
    { freq: 783.99, start: 0.07, duration: 0.13, gain: 0.10, type: 'sine' },
  ],
  urgent: [
    { freq: 880.0, start: 0, duration: 0.11, gain: 0.13, type: 'triangle' },
    { freq: 659.25, start: 0.11, duration: 0.11, gain: 0.11, type: 'triangle' },
    { freq: 880.0, start: 0.22, duration: 0.16, gain: 0.13, type: 'triangle' },
  ],
  sent: [
    { freq: 739.99, start: 0, duration: 0.09, gain: 0.07, type: 'sine' },
  ],
};

export const playSound = (kind = 'notification', { force = false } = {}) => {
  if (!force && !isSoundEnabled()) return false;

  const preset = TONE_PRESETS[kind] || TONE_PRESETS.notification;
  const isIncoming = kind === 'notification' || kind === 'message' || kind === 'urgent';

  if (!force && isIncoming) {
    const nowMs = Date.now();
    if (nowMs - lastIncomingPlayAt < 1500) {
      return false;
    }
    lastIncomingPlayAt = nowMs;
  }

  triggerHaptic(kind);

  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    if (ctx.state !== 'running') {
      // If context is still suspended prior to first gesture, avoid queuing stale tones
      return false;
    }

    const baseTime = ctx.currentTime + 0.01;
    for (const note of preset) {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = note.type || 'sine';
      osc.frequency.setValueAtTime(note.freq, baseTime + note.start);

      const startAt = baseTime + note.start;
      const endAt = startAt + note.duration;

      gainNode.gain.setValueAtTime(0.0001, startAt);
      gainNode.gain.exponentialRampToValueAtTime(note.gain, startAt + 0.015);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, endAt);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(startAt);
      osc.stop(endAt + 0.02);
    }
    return true;
  } catch {
    return false;
  }
};

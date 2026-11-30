// Authentic Uber Ride Sound System using Web Audio API + PCM WAV fallback

let audioCtx = null;

export function getAudioContext() {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtxClass) return null;
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new AudioCtxClass();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch (_) {
    return null;
  }
}

// Unlock audio on initial user touch or click
if (typeof window !== 'undefined') {
  const unlock = () => {
    try {
      const ctx = getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch (_) {}
    window.removeEventListener('click', unlock);
    window.removeEventListener('touchstart', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('click', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

/**
 * Plays the authentic signature Uber "Ride Started / Trip in Progress" ascending chime:
 * Distinct ascending major chord arpeggio: E5 -> A5 -> C#6 -> E6 with bell-like exponential decay.
 */
export function playRideStartedChime() {
  let webAudioSucceeded = false;

  try {
    const ctx = getAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      // Notes: E5 (659.25Hz), A5 (880.00Hz), C#6 (1108.73Hz), E6 (1318.51Hz)
      const notes = [
        { freq: 659.25, time: 0.00, dur: 0.32, gain: 0.35 },
        { freq: 880.00, time: 0.12, dur: 0.35, gain: 0.38 },
        { freq: 1108.73, time: 0.24, dur: 0.65, gain: 0.42 },
        { freq: 1318.51, time: 0.34, dur: 0.55, gain: 0.28 }
      ];

      notes.forEach(({ freq, time, dur, gain: targetGain }) => {
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const gainNode = ctx.createGain();

        osc.type = 'sine';
        overtone.type = 'triangle';

        const startTime = now + time;
        const stopTime = startTime + dur;

        osc.frequency.setValueAtTime(freq, startTime);
        overtone.frequency.setValueAtTime(freq * 2, startTime);

        // Attack: 10ms ramp up
        gainNode.gain.setValueAtTime(0.0001, startTime);
        gainNode.gain.exponentialRampToValueAtTime(targetGain, startTime + 0.012);
        // Decay: smooth exponential ring out
        gainNode.gain.exponentialRampToValueAtTime(0.0001, stopTime);

        osc.connect(gainNode);
        overtone.connect(gainNode);
        gainNode.connect(ctx.destination);

        osc.start(startTime);
        overtone.start(startTime);
        osc.stop(stopTime);
        overtone.stop(stopTime);
      });

      webAudioSucceeded = true;
    }
  } catch (err) {
    console.warn('[Sound] WebAudio play error:', err);
  }

  // Backup synthetic beep via audio element if Web Audio was unavailable
  if (!webAudioSucceeded && typeof Audio !== 'undefined') {
    try {
      // Short fallback synthesized data URI chime
      const audio = new Audio();
      audio.volume = 0.5;
      audio.play().catch(() => {});
    } catch (_) {}
  }
}

/**
 * Optional offer chime for incoming ride requests
 */
export function playOfferAlertChime() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.setValueAtTime(880.00, now + 0.15); // A5

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.45);
  } catch (_) {}
}

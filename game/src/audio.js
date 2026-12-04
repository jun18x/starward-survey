// Synthesized sound for STARWARD SURVEY — no samples, no files.
//
// A soft thruster wash while the engine burns, a rising ping while a scan
// runs, chimes for discoveries and harvests, a low alarm inside the
// radiation ring, and a small fanfare when the anomaly opens. The audio
// context is created lazily on the first user gesture; M mutes everything.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let thrustGain = null;
  let alarmOsc = null;
  let alarmGain = null;

  // Build the context and the always-on thruster loop on first use.
  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    // Thruster: looped filtered noise whose gain follows the burn.
    const len = Math.floor(ctx.sampleRate * 1.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    thrustGain = ctx.createGain();
    thrustGain.gain.value = 0;
    noise.connect(filter).connect(thrustGain).connect(master);
    noise.start();
    return true;
  }

  // One short swept tone, scheduled now or after a delay.
  function tone(freqA, freqB, seconds, type = 'sine', gain = 0.16, delay = 0) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(freqB, 1), t0 + seconds);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + seconds);
    osc.connect(g).connect(master);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  // A little arpeggio helper: the same tone stepped through a chord.
  function arpeggio(freqs, seconds, type = 'triangle', gain = 0.12, step = 0.09) {
    freqs.forEach((f, i) => tone(f, f, seconds, type, gain, i * step));
  }

  return {
    unlock: () => ensure(),
    setMuted(value) {
      muted = value;
      if (master) master.gain.value = value ? 0 : 0.5;
    },
    isMuted: () => muted,
    // The thruster loop follows the burn, fading in and out.
    thrust(on) {
      if (!ctx || !thrustGain) return;
      thrustGain.gain.setTargetAtTime(on ? 0.11 : 0, ctx.currentTime, 0.08);
    },
    // The scan ping climbs as the scan completes (t is 0..1).
    scanPing(t) {
      tone(500 + t * 700, 560 + t * 760, 0.09, 'sine', 0.05);
    },
    discovered() {
      tone(660, 660, 0.12, 'triangle', 0.14);
      tone(880, 880, 0.16, 'triangle', 0.12, 0.09);
    },
    harvestTick() {
      tone(1180, 1420, 0.05, 'square', 0.03);
    },
    artifact() {
      arpeggio([523, 659, 784, 1046], 0.22);
    },
    bump() {
      tone(120, 55, 0.18, 'sawtooth', 0.16);
    },
    // The radiation alarm is a single held oscillator, started and stopped.
    alarm(on) {
      if (!ensure()) return;
      if (on && !alarmOsc) {
        alarmOsc = ctx.createOscillator();
        alarmOsc.type = 'sine';
        alarmOsc.frequency.value = 196;
        alarmGain = ctx.createGain();
        alarmGain.gain.value = 0.045;
        alarmOsc.connect(alarmGain).connect(master);
        alarmOsc.start();
      } else if (!on && alarmOsc) {
        alarmOsc.stop();
        alarmOsc = null;
        alarmGain = null;
      }
    },
    fanfare() {
      arpeggio([392, 523, 659, 784, 1046], 0.34, 'triangle', 0.13, 0.11);
    },
    lost() {
      tone(320, 60, 1.1, 'sawtooth', 0.12);
    },
  };
}

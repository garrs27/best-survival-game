// All of Emberfall's sound, made from WebAudio oscillators — no audio files, no
// network. Short blips for pickups, a woody knock for chopping, a low growl when a
// wolf bites, a warm crackle chord at dawn. The context is created on the first
// user gesture, so browsers never complain; M toggles mute.

export function createSound() {
  let context = null;
  let master = null;
  let muted = false;
  let crackleTimer = null;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = 0.22;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, duration, type, volume, slideTo) {
    if (!ensure() || muted || context.state === 'suspended') return;
    try {
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, context.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), context.currentTime + duration);
      gain.gain.setValueAtTime(volume || 0.5, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(context.currentTime + duration + 0.02);
    } catch {
      // Sound is garnish: a failure here must never break the game.
    }
  }

  function noiseBurst(duration, volume, lowpass) {
    if (!ensure() || muted || context.state === 'suspended') return;
    try {
      const length = Math.max(1, Math.floor(context.sampleRate * duration));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass || 900;
      const gain = context.createGain();
      gain.gain.value = volume || 0.4;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start();
    } catch {
      // See above.
    }
  }

  return {
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    get muted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    chop() { noiseBurst(0.09, 0.5, 700); tone(140, 0.08, 'triangle', 0.4, 90); },
    pickup() { tone(660, 0.09, 'sine', 0.45, 990); },
    eat() { tone(420, 0.12, 'sine', 0.4, 620); tone(560, 0.1, 'sine', 0.3, 760); },
    build() { tone(220, 0.14, 'triangle', 0.5, 180); noiseBurst(0.12, 0.3, 500); },
    fire() { noiseBurst(0.35, 0.35, 1400); tone(180, 0.3, 'sawtooth', 0.12, 90); },
    hurt() { tone(110, 0.25, 'sawtooth', 0.55, 60); },
    wolfDown() { tone(320, 0.2, 'square', 0.25, 120); tone(480, 0.16, 'sine', 0.3, 720); },
    wolfFled() { tone(520, 0.12, 'sine', 0.35, 780); },
    dusk() { tone(196, 0.5, 'sine', 0.3, 147); tone(147, 0.6, 'sine', 0.25, 110); },
    dawn() { tone(262, 0.3, 'sine', 0.35, 392); tone(392, 0.4, 'sine', 0.3, 523); },
    fail() { tone(160, 0.16, 'square', 0.2, 120); },
    startCrackle() {
      if (crackleTimer !== null) return;
      crackleTimer = window.setInterval(() => {
        if (!muted && context) noiseBurst(0.05, 0.06, 2400);
      }, 420);
    },
    stopCrackle() {
      if (crackleTimer !== null) {
        window.clearInterval(crackleTimer);
        crackleTimer = null;
      }
    },
  };
}

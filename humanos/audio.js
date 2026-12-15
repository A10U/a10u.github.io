(() => {
  'use strict';

  let ctx, active;
  let volume = 0.45;

  function unlock() {
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return false;
      if (!ctx || ctx.state === 'closed') {
        stop();
        ctx = new Audio();
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  // Render once per selection. Native buffer playback needs no animation loop.
  function soundscape(mode) {
    const rate = 22050;
    const length = 18 * rate;
    const buffer = ctx.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel);
      let low = 0, mid = 0, high = 0, drop = 0, swell = 0;
      for (let i = 0; i < length; i++) {
        const noise = Math.random() * 2 - 1;
        low += 0.034 * (noise - low);
        mid += 0.21 * (noise - mid);
        high += 0.70 * (noise - high);
        if (mode === 'rain') {
          drop = Math.random() < 0.004 ? Math.random() ** 2 : drop * 0.992;
          samples[i] = low * 0.14 + mid * 0.05 + high * 0.07 + (high - mid) * drop * 0.26;
        } else {
          if (i % 32 === 0) {
            const phase = 2 * Math.PI * i / length;
            swell = 0.5 + 0.5 * Math.sin(phase * 2 + 0.55 * Math.sin(phase * 3) + channel * 0.22);
          }
          samples[i] = mode === 'sea'
            ? low * (0.29 + 0.22 * swell) + mid * 0.06 + high * (0.008 + 0.07 * swell ** 3)
            : low * (0.23 + 0.17 * swell) + mid * 0.035 + high * 0.006;
        }
        samples[i] *= Math.min(1, i / 80, (length - i - 1) / 80);
      }
    }
    return buffer;
  }

  function tone(output, start, frequency, duration, level, glide = 1) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.setValueAtTime(frequency, start);
    osc.frequency.exponentialRampToValueAtTime(frequency * glide, start + duration * 0.6);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.00001, start + duration);
    osc.connect(gain);
    gain.connect(output);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    osc.start(start);
    osc.stop(start + duration);
  }

  function birds(track) {
    if (track !== active || ctx.state === 'closed') return;
    track.timer = setTimeout(() => birds(track), 11000 + Math.random() * 16000);
    if (ctx.state !== 'running') return;
    const pitch = 1700 + Math.random() * 650;
    const now = ctx.currentTime;
    tone(track.gain, now, pitch, 0.28, 0.018, 1.42);
    tone(track.gain, now + 0.15, pitch * 1.23, 0.4, 0.023, 0.73);
    if (Math.random() > 0.5) tone(track.gain, now + 0.42, pitch, 0.22, 0.014, 1.35);
  }

  function stop() {
    if (!active) return;
    const { source, gain, timer } = active;
    active = null;
    clearTimeout(timer);
    if (ctx.state === 'closed') return;
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.10);
    source.stop(ctx.currentTime + 0.8);
  }

  function setAmbience(mode) {
    try {
      if (mode === 'off') { stop(); return true; }
      if (!['rain', 'forest', 'sea'].includes(mode) || !unlock()) return false;
      if (active?.mode === mode && active.source.context === ctx) return true;
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = soundscape(mode);
      source.loop = true;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.onended = () => { source.disconnect(); gain.disconnect(); };
      stop();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.28);
      source.start();
      const track = active = { mode, source, gain };
      if (mode === 'forest') track.timer = setTimeout(() => birds(track), 2400);
      return true;
    } catch {
      return false;
    }
  }

  function setVolume(fraction) {
    if (!Number.isFinite(fraction)) return false;
    volume = Math.max(0, Math.min(1, fraction));
    try {
      if (active) active.gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.035);
      return true;
    } catch {
      return false;
    }
  }

  function chime() {
    if (!unlock()) return false;
    try {
      const now = ctx.currentTime;
      tone(ctx.destination, now, 392, 3.6, 0.076);
      tone(ctx.destination, now, 393.3, 2.8, 0.025);
      tone(ctx.destination, now, 797, 2.0, 0.026);
      tone(ctx.destination, now, 1190, 1.15, 0.012);
      return true;
    } catch {
      return false;
    }
  }

  window.HumanAudio = Object.freeze({ unlock, setAmbience, setVolume, chime });
})();

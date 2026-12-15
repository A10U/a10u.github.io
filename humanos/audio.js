(() => {
  'use strict';

  let ctx, active;
  let volume = 0.45;
  let loopFile = true;
  const rainURL = 'assets/rain.mp3';
  let rainBytes;
  let narration;
  const guides = window.HumanGuides = Object.create(null);
  const loading = new Map();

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

  // The website loads only the selected narrator. The download includes every voice.
  function loadGuide(code) {
    if (guides[code]) return Promise.resolve(guides[code]);
    if (!/^(en|th|zh|ja)(-male)?$/.test(code)) return Promise.reject(new Error('Unknown narrator'));
    if (!loading.has(code)) {
      const request = new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = 'assets/guide-' + code + '.js';
        script.onload = script.onerror = () => {
          script.remove();
          if (guides[code]) resolve(guides[code]);
          else reject(new Error('Voice unavailable'));
        };
        document.head.append(script);
      }).finally(() => loading.delete(code));
      loading.set(code, request);
    }
    return loading.get(code);
  }

  function backgroundVolume() {
    return narration?.source ? volume * 0.42 : volume;
  }
  function mixBackground(fade) {
    const level = backgroundVolume();
    if (active?.gain) active.gain.gain.setTargetAtTime(level, ctx.currentTime, fade);
    else if (active?.media) active.media.volume = level;
  }

  function startNarration(clip) {
    if (narration !== clip || clip.paused || !clip.buffer) return;
    const source = clip.source = ctx.createBufferSource();
    source.buffer = clip.buffer;
    source.connect(ctx.destination);
    source.onended = () => {
      source.disconnect();
      if (clip.source !== source || narration !== clip) return;
      narration = null;
      mixBackground(0.36);
      clip.notify('done');
    };
    clip.start = ctx.currentTime;
    source.start(clip.start, clip.offset);
    mixBackground(0.08);
    clip.notify('playing');
  }

  function pauseNarration(paused) {
    const clip = narration;
    if (!clip || clip.paused === paused) return;
    clip.paused = paused;
    if (!paused) {
      unlock();
      startNarration(clip);
    } else if (clip.source) {
      clip.offset += Math.max(0, ctx.currentTime - clip.start);
      clip.source.stop();
      clip.source = null;
      mixBackground(0.3);
    }
  }
  function stopNarration() {
    if (!narration) return;
    const clip = narration;
    narration = null;
    clip.source?.stop();
    mixBackground(0.3);
    clip.notify('done');
  }
  async function narrate(code, practice, index, notify) {
    stopNarration();
    if (!unlock()) return notify('error');
    const clip = narration = { offset: 0, paused: false, notify };
    notify('loading');
    try {
      const pack = await loadGuide(code);
      if (clip !== narration) return;
      const bytes = atob(pack[practice][index]);
      const data = Uint8Array.from(bytes, c => c.charCodeAt(0));
      clip.buffer = await ctx.decodeAudioData(data.buffer);
      startNarration(clip);
    } catch {
      if (clip !== narration) return;
      narration = null;
      mixBackground(0.3);
      notify('error');
    }
  }

  // Keep the compressed recording between sessions. Release decoded PCM on stop.
  async function readRain() {
    if (rainURL.startsWith('data:')) {
      const bytes = atob(rainURL.slice(rainURL.indexOf(',') + 1));
      return Uint8Array.from(bytes, c => c.charCodeAt(0)).buffer;
    }
    const response = await fetch(rainURL);
    if (!response.ok) throw new Error('Rain recording unavailable');
    return response.arrayBuffer();
  }

  async function prepareRain(track) {
    try {
      rainBytes ??= readRain();
      const bytes = await rainBytes;
      if (track !== active) return;
      const buffer = await ctx.decodeAudioData(bytes.slice(0));
      if (track !== active) return;
      // Both ends include 0.5 s of the same sound beyond the seam to
      // keep codec padding and decode transients outside the loop.
      const loopStart = 0.679; // Low-amplitude splice on both stereo channels.
      const duration = 36;
      if (buffer.duration < loopStart + duration) throw new Error('Incomplete rain recording');
      track.buffer = buffer;
      track.loopStart = loopStart;
      track.duration = duration;
    } catch {
      rainBytes = null;
      if (track !== active) return;
      // Retain the lightweight generator if a transfer or MP3 decode fails.
      track.buffer = soundscape('rain');
    }
    if (!track.paused) startBuffer(track);
  }

  // Render once per selection. Native buffer playback needs no animation loop.
  function soundscape(mode) {
    const rate = 22050;
    const length = 18 * rate;
    const blend = mode === 'forest' ? 0 : rate / 10;
    const buffer = ctx.createBuffer(2, length, rate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel);
      let low = 0, mid = 0, high = 0, soft = 0, drop = 0, patter = 0, swell = 0;
      for (let i = -blend; i < length; i++) {
        const noise = Math.random() * 2 - 1;
        low += 0.034 * (noise - low);
        mid += 0.21 * (noise - mid);
        high += 0.70 * (noise - high);
        soft += 0.32 * (high - soft);
        let sample;
        if (mode === 'rain') {
          drop = Math.random() < 0.0018 ? Math.random() ** 2 : drop * 0.9954;
          patter += 0.024 * (drop - patter);
          sample = low * 0.10 + mid * 0.045 + soft * 0.023 + (soft - low) * patter * 0.19;
        } else {
          if (i % 32 === 0) {
            const phase = 2 * Math.PI * i / length;
            swell = 0.5 + 0.5 * Math.sin(phase * 2 + 0.55 * Math.sin(phase * 3) + channel * 0.22);
          }
          sample = mode === 'sea'
            ? low * (0.11 + 0.13 * swell) + mid * 0.022 + soft * (0.002 + 0.030 * swell ** 3)
            : low * (0.23 + 0.17 * swell) + mid * 0.035 + high * 0.006;
        }
        // Blend the last 100 ms into the continuous lead-in to frame zero.
        if (!blend) samples[i] = sample * Math.min(1, i / 80, (length - i - 1) / 80);
        else if (i < 0) samples[length + i] = sample;
        else if (i < length - blend) samples[i] = sample;
        else {
          const angle = (i - length + blend) * Math.PI / (2 * blend);
          samples[i] = sample * Math.cos(angle) + samples[i] * Math.sin(angle);
        }
      }
    }
    return buffer;
  }

  // Bake the score so background tabs can play without JS scheduling timers.
  function instrumental(mode) {
    const rate = 12000;
    const buffer = ctx.createBuffer(1, 96 * rate, rate);
    const samples = buffer.getChannelData(0);
    // A damped sine resonator with a rounded attack and a tail across the loop.
    function partial(at, hz, level, seconds, attack) {
      const total = Math.round(seconds * rate);
      const rise = Math.round(attack * rate);
      const omega = 2 * Math.PI * hz / rate;
      const decay = Math.exp(-7 / total);
      const a = 2 * decay * Math.cos(omega), b = decay * decay;
      let i = Math.round(at * rate), x = 0, y = Math.sin(omega) * level;
      for (let n = 0; n < total; n++) {
        if (i === samples.length) i = 0;
        samples[i++] += x * Math.min(1, n / rise, (total - n) / 300);
        const next = a * y - b * x;
        x = y;
        y = next;
      }
    }

    const pitch = midi => 440 * 2 ** ((midi - 69) / 12);
    if (mode === 'bells') {
      const strikes = [[0.5, 57], [14, 64], [29, 62], [42, 57], [59, 59], [71, 66], [83, 62]];
      for (const [at, key] of strikes) {
        const hz = pitch(key);
        partial(at, hz, 0.055, 24, 0.055);
        partial(at, hz + 0.49, 0.019, 20, 0.075);
        partial(at, hz * 2.018, 0.015, 12, 0.028);
        partial(at, hz * 3.095, 0.005, 6, 0.024);
      }
      return buffer;
    }

    // Six-second phrases. A low open fifth supports an answering harp line.
    const bass = [50, 47, 43, 45, 50, 47, 43, 45, 47, 43, 50, 45, 43, 47, 45, 50];
    const melody = [
      [66, 69, 76, 74], [71, 69, 66], [67, 71, 74, 71], [69, 64],
      [62, 66, 69, 74], [78, 76, 74], [71, 67, 62, 71], [69, 76, 73],
      [71, 74, 78], [79, 78, 74, 71], [69, 66, 64, 62], [64, 69],
      [71, 74, 79, 78], [74, 71, 66], [64, 69, 73, 76], [74, 69, 66]
    ];
    function pluck(at, key, level) {
      const hz = pitch(key);
      partial(at, hz, level, 6.8, 0.026);
      partial(at, hz * 1.002, level * 0.19, 5.9, 0.05);
      partial(at, hz * 2.001, level * 0.23, 3.4, 0.019);
      partial(at, hz * 3.004, level * 0.065, 1.9, 0.013);
    }
    melody.forEach((line, bar) => {
      const at = bar * 6;
      pluck(at, bass[bar], 0.032);
      pluck(at + 1.5, bass[bar] + 7, 0.019);
      const beats = bar % 2 ? [0.4, 2.25, 4.52, 5.24] : [0.75, 1.87, 3.02, 4.5];
      line.forEach((key, j) => pluck(at + beats[j], key, [0.035, 0.025, 0.032, 0.023][j]));
    });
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
    if (track !== active || track.paused || ctx.state === 'closed') return;
    track.timer = setTimeout(() => birds(track), 11000 + Math.random() * 16000);
    if (ctx.state !== 'running') return;
    const pitch = 1700 + Math.random() * 650;
    const now = ctx.currentTime;
    tone(track.gain, now, pitch, 0.28, 0.018, 1.42);
    tone(track.gain, now + 0.15, pitch * 1.23, 0.4, 0.023, 0.73);
    if (Math.random() > 0.5) tone(track.gain, now + 0.42, pitch, 0.22, 0.014, 1.35);
  }

  function connect(track, source, fade) {
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.setTargetAtTime(backgroundVolume(), now, fade);
    source.connect(gain);
    gain.connect(ctx.destination);
    track.source = source;
    track.gain = gain;
  }

  function startBuffer(track) {
    if (!track.buffer) return; // A resume can precede the first decode.
    const source = ctx.createBufferSource();
    source.buffer = track.buffer;
    source.loop = true;
    if (track.loopStart) {
      source.loopStart = track.loopStart;
      source.loopEnd = track.loopStart + track.duration;
    }
    connect(track, source, track.offset ? 0.04 : 0.24);
    const gain = track.gain;
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    track.start = ctx.currentTime;
    source.start(track.start, (track.loopStart || 0) + track.offset);
    if (track.mode === 'forest') track.timer = setTimeout(() => birds(track), 2400);
  }

  function pauseBuffer(track) {
    clearTimeout(track.timer);
    const { source, gain } = track;
    if (!source) return;
    track.source = track.gain = null;
    const now = ctx.currentTime;
    track.offset = (track.offset + now - track.start) % (track.duration || track.buffer.duration);
    if (ctx.state === 'running') {
      gain.gain.setTargetAtTime(0, now, 0.018);
      source.stop(now + 0.14);
    } else {
      source.disconnect();
      gain.disconnect();
      if (ctx.state !== 'closed') source.stop();
    }
  }

  function stop() {
    const track = active;
    active = null;
    if (!track) return;
    if (!track.media) {
      pauseBuffer(track);
      track.buffer = null;
      return;
    }
    const { media, url } = track;
    media.onerror = null;
    track.media = track.url = null;
    try {
      media.pause();
      track.source?.disconnect();
      track.gain?.disconnect();
      track.source = track.gain = null;
      media.removeAttribute('src');
      media.load();
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function setAmbience(mode) {
    try {
      if (mode === 'off') { stop(); return true; }
      if (!['rain', 'forest', 'sea', 'bells', 'music'].includes(mode) || !unlock()) return false;
      if (active?.mode === mode) return setPaused(false);
      if (mode === 'rain') {
        stop();
        const track = active = { mode, offset: 0, paused: false };
        prepareRain(track).catch(() => mediaError(track));
        return true;
      }
      const buffer = mode === 'bells' || mode === 'music' ? instrumental(mode) : soundscape(mode);
      stop();
      active = { mode, buffer, offset: 0, paused: false };
      startBuffer(active);
      return true;
    } catch {
      stop();
      return false;
    }
  }

  function mediaError(track) {
    if (active !== track) return;
    stop();
    window.dispatchEvent(new Event('human-audio-error'));
  }

  function playFile(track) {
    const run = ++track.run;
    track.media.play()?.catch(() => {
      // A pause can reject an earlier pending play, even after another resume.
      if (track.run === run && !track.paused) mediaError(track);
    });
  }

  function setFile(file) {
    if (!file?.size || !window.Audio || !window.URL?.createObjectURL) return false;
    try {
      const media = new window.Audio();
      stop();
      const useGain = unlock() && ctx.createMediaElementSource;
      const url = URL.createObjectURL(file);
      const track = active = { media, url, paused: false, run: 0 };
      media.loop = loopFile;
      media.preload = 'metadata';
      media.onerror = () => mediaError(track);
      // The element streams a local blob. A gain node also works on iOS,
      // where the element's own volume control may be read-only.
      if (useGain) {
        connect(track, ctx.createMediaElementSource(media), 0.025);
      } else {
        media.volume = backgroundVolume();
      }
      media.src = url;
      playFile(track);
      return true;
    } catch {
      stop();
      return false;
    }
  }

  function setLoop(enabled) {
    loopFile = !!enabled;
    if (active?.media) active.media.loop = loopFile;
    return true;
  }

  function setPaused(paused) {
    const track = active;
    if (!track || track.paused === !!paused) return true;
    try {
      track.paused = !!paused;
      if (track.media) {
        if (paused) track.media.pause();
        else if (!track.media.ended) {
          if (track.gain && (!unlock() || active !== track)) return false;
          playFile(track);
        }
      } else if (paused) pauseBuffer(track);
      else {
        if (!unlock() || active !== track) return false;
        startBuffer(track);
      }
      return true;
    } catch {
      stop();
      return false;
    }
  }

  function setVolume(fraction) {
    if (!Number.isFinite(fraction)) return false;
    volume = Math.max(0, Math.min(1, fraction));
    try {
      mixBackground(0.035);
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

  window.HumanAudio = Object.freeze({
    unlock, setAmbience, setFile, setLoop, setPaused, setVolume, chime,
    loadGuide, narrate, pauseNarration, stopNarration
  });
})();

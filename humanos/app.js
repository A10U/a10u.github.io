
'use strict';
const languages = [
  {code:'en', locale:'en-US', label:'English', list:window.HUMAN_PRACTICES_EN},
  {code:'th', locale:'th-TH', label:'ไทย', list:window.HUMAN_PRACTICES},
  {code:'zh', locale:'zh-CN', label:'简体中文', list:window.HUMAN_PRACTICES_ZH},
  {code:'ja', locale:'ja-JP', label:'日本語', list:window.HUMAN_PRACTICES_JA}
];
const store = window.HumanStore;
const audio = window.HumanAudio;
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const main = $('#main'), panel = $('#panel'), player = $('#player'), sounds = $('#sound-panel');
const durationDialog = $('#duration-panel');
const presets = [1, 3, 5, 10, 15, 30];
const maxMinutes = 24 * 60;
const languageKey = 'human-os:language';
const onlineEdition = ['https:','http:'].includes(location.protocol) && !!document.querySelector('link[rel=manifest]');
let installPrompt = null, cached = false;
let lang = languages[0];
try { lang = languages.find(l => l.code === localStorage.getItem(languageKey)) || lang; } catch {}
let prefs = store.getSettings();
let quickMinutes = 3, timerMinutes = 5, detailMinutes;
let ambience = prefs.ambience, volume = prefs.volume;
let audioFile = null;
audio.setVolume(volume / 100);
audio.setLoop(prefs.loopFile);
let session = null, interval, wakeLock;
const t = (key, n) => window.HUMAN_LABELS[key][languages.indexOf(lang)].replace('{n}', n);
const mins = n => t('minute', n);
const byId = id => lang.list.find(p => p.id === id);
const route = () => ['timer','history'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
const dateText = (d, options) => new Intl.DateTimeFormat(lang.locale, options).format(d);
const storageNote = () => t(store.isPersistent() ? 'privacy' : 'temporary');
const art = (i, extra='') => `<span class="art ${extra}" aria-hidden="true" style="--x:${(i%4)*100/3}%;--y:${i>3?100:0}%"></span>`;
const iconButton = (action, name, label, cls='') =>
  `<button class="icon-btn ${cls}" data-act="${action}" aria-label="${label}" title="${label}">${icon(name,22)}</button>`;
const dismiss = () => iconButton('close','x',t('close'),'dismiss');
const primary = (action, label, symbol='play') =>
  `<button class="primary" data-act="${action}">${symbol ? icon(symbol,20) : ''}${label}</button>`;
const clipTime = n => String(n).padStart(2, '0');
function formatTime(seconds) {
  const h = Math.floor(seconds / 3600);
  const mmss = clipTime(Math.floor(seconds / 60) % 60) + ':' + clipTime(seconds % 60);
  return h ? clipTime(h) + ':' + mmss : mmss;
}
const soundText = () => t(ambience === 'off' ? 'sounds' : ambience);
const soundButton = () => `<button class="sound-button" data-act="sounds" aria-haspopup="dialog" aria-label="${t('sounds')} · ${t(ambience)}" data-on="${ambience!=='off'}">
  ${icon('wave',19)}<span>${soundText()}</span></button>`;

function languagePicker() {
  return `<label class="language">${icon('globe',20)}<span>${lang.label}</span>${icon('down',16)}
    <select data-lang aria-label="${t('lang')}">${languages.map(l =>
      `<option value="${l.code}" lang="${l.code}" ${l===lang?'selected':''}>${l.label}</option>`).join('')}</select>
    </label>`;
}

function applySettings() {
  document.documentElement.classList.toggle('large', prefs.largeText);
  document.documentElement.classList.toggle('reduced', prefs.reducedMotion);
}

function render() {
  applySettings();
  const page = route();
  document.documentElement.lang = lang.code;
  document.title = `Human OS · ${t(page)}`;
  $('nav').innerHTML = ['home','timer','history'].map(key => `<a href="#${key}" ${key===page?'aria-current="page"':''}>
    ${icon(key,20)}${t(key)}</a>`).join('');
  $('.preferences').innerHTML = languagePicker() + '<span class="divider"></span>' + iconButton('settings','settings',t('settings'));
  main.innerHTML = page === 'home' ? homeView() : page === 'timer' ? timerView() : historyView();
  if (page === 'timer') updateTimerMinutes(timerMinutes);
}

function homeView() {
  const next = lang.list[0];
  const message = ['quote','quote2','quote3'][new Date().getDate() % 3];
  return `<section class="hero">
    <div class="hero-copy">
      <div class="eyebrow">${icon('sun',21)}${t('daily')}</div>
      <h1>${next.name}</h1>
      <p>${t('tagline')}</p>
      <div class="hero-actions">
        ${primary('quick',t('start'))}
        <label class="quick-time">${icon('clock',19)}<span>${mins(quickMinutes)}</span>${icon('down',16)}
          <select aria-label="${t('duration')}" id="quick-time">${quickOptions()}</select>
        </label>
      </div>
    </div>
    ${soundButton()}
  </section>
  <section class="choices">
    <div class="section-title"><h2>${t('explore')}</h2>
      <button class="guide" data-act="guide">${art(7)}${icon('book',19)}${t('guide')}</button>
    </div>
    <div class="cards">${lang.list.map((p,i)=>`
      <button class="card" data-act="practice" data-id="${p.id}" aria-haspopup="dialog">
        ${art(i)}<span class="card-body"><strong>${p.title}</strong><span class="time">${icon('clock',14)}${mins(p.minutes)}</span></span>
      </button>`).join('')}
    </div>
  </section>
  <div class="insights">${weekView(true)}
    <aside class="thought"><h3>${icon('leaf',19)}${t('thought')}</h3><p>${t(message)}</p></aside>
  </div>`;
}

function weekView(link) {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0,0,0,0);
  start.setDate(start.getDate() - (start.getDay()+6)%7);
  const records = store.history().filter(r => r.at >= +start && r.at <= +now);
  const days = new Set(records.map(r => new Date(r.at).getDay()));
  const minutes = Math.round(records.reduce((n,r) => n+r.seconds,0)/60);
  const dates = Array.from({length:7},(_,i)=>{
    const d = new Date(start);
    d.setDate(start.getDate()+i);
    const today = d.getDay()===now.getDay(), done = days.has(d.getDay());
    const short = dateText(d,{weekday:lang.code==='en'?'short':'narrow'});
    return `<span class="week-day ${today?'today':''} ${done?'checked':''}" ${today?'aria-current="date"':''} title="${dateText(d,{weekday:'long',month:'short',day:'numeric'})}">
      ${short}<span class="day-circle">${done?icon('check',17):''}</span></span>`;
  }).join('');
  const heading = link ? 'h3' : 'h2';
  const body = `<div class="week-text"><${heading}>${icon('calendar',20)}${t('week')}</${heading}>
    <p>${t(days.size===1?'day':'days',days.size)}<span class="sep">·</span>${mins(minutes)}</p></div>
    <div class="week-days">${dates}</div>`;
  return link ? `<a class="week" href="#history" title="${t('view')}">${body}</a>` : `<section class="week">${body}</section>`;
}

function historyView() {
  const records = store.history();
  let last = '';
  const rows = records.map(r=>{
    const at = new Date(r.at);
    const date = at.toDateString() === new Date().toDateString() ? t('today') :
      dateText(at,{weekday:'short',day:'numeric',month:'short',year:'numeric'});
    const p = byId(r.id);
    const heading = last === date ? '' : `<h3 class="date">${date}</h3>`;
    last = date;
    return `${heading}<div class="entry">${art(p?lang.list.indexOf(p):7)}
      <div><strong>${p?p.name:t('free')}</strong><p>${dateText(at,{hour:'2-digit',minute:'2-digit'})}</p></div>
      <span>${icon('clock',16)}${mins(Math.round(r.seconds/60))}</span></div>`;
  }).join('');
  return `<div class="history-page">
    <div class="section-title"><h1>${t('all')}</h1>
    ${records.length?`<button data-act="clear" class="text-button">${icon('trash',16)}${t('clear')}</button>`:''}</div>
    ${weekView(false)}
    ${rows || `<div class="empty">${art(7)}<p>${t('empty')}</p><a href="#home" class="primary">${t('explore')}</a></div>`}
    ${ambience!=='off'?soundButton():''}
    <p class="footnote">${storageNote()}</p>
  </div>`;
}

function quickOptions() {
  const choices = [...new Set([...presets,quickMinutes])].sort((a,b)=>a-b);
  return choices.map(n=>`<option value="${n}" ${quickMinutes===n?'selected':''}>${mins(n)}</option>`).join('') +
    `<option value="custom">${t('customTime')}…</option>`;
}

function customLabel(minutes) {
  return presets.includes(minutes) ? t('customTime') : t('customTime') + ' · ' + mins(minutes);
}

function timeChips(action, selected) {
  return `<div class="chips">${presets.map(n =>
    `<button data-act="${action}" data-min="${n}" aria-pressed="${selected===n}">${mins(n)}</button>`).join('')}
    <button data-act="custom" data-for="${action}" aria-haspopup="dialog" aria-pressed="${!presets.includes(selected)}">
      ${icon('edit',16)}<span>${customLabel(selected)}</span>
    </button>
  </div>`;
}

function markDuration(action, minutes) {
  $$(`[data-act="${action}"]`).forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.min)===minutes));
  const custom = $(`[data-act="custom"][data-for="${action}"]`);
  custom.setAttribute('aria-pressed',!presets.includes(minutes));
  custom.querySelector('span').textContent = customLabel(minutes);
}

function applyDuration(target, minutes) {
  if (target === 'preset') return updateTimerMinutes(minutes);
  if (target === 'duration') {
    detailMinutes = minutes;
    markDuration(target,minutes);
    return;
  }
  quickMinutes = minutes;
  $('#quick-time').innerHTML = quickOptions();
  $('.quick-time span').textContent = mins(minutes);
}

function customDuration(target) {
  const current = target === 'quick' ? quickMinutes : target === 'duration' ? detailMinutes : timerMinutes;
  durationDialog.innerHTML = `${dismiss()}<h2 id="duration-heading">${t('customTime')}</h2>
    <form novalidate>
      <label class="manual-time">
        <input autofocus id="custom-minutes" inputmode="numeric" autocomplete="off" value="${current}" aria-describedby="time-help">
        <span>${t('minutesLabel')}</span>
      </label>
      <p id="time-help">${t('timeHelp')}</p>
      <output aria-live="polite" for="custom-minutes">${formatTime(current*60)}</output>
      <div class="pair">
        <button type="button" class="secondary" data-act="close">${t('cancel')}</button>
        <button type="submit" class="primary">${t('applyTime')}</button>
      </div>
    </form>`;
  const input = $('#custom-minutes');
  const form = durationDialog.querySelector('form');
  function validate() {
    const raw = input.value.trim().normalize('NFKC').replace(/[๐-๙]/g,d=>String(d.charCodeAt(0)-0x0e50));
    const value = /^[0-9]+$/.test(raw) ? Number(raw) : 0;
    const valid = value >= 1 && value <= maxMinutes;
    input.setAttribute('aria-invalid',!valid);
    form.querySelector('output').textContent = valid ? formatTime(value*60) : '—';
    form.querySelector('[type=submit]').disabled = !valid;
    return valid ? value : null;
  }
  input.oninput = validate;
  form.onsubmit = e=>{
    e.preventDefault();
    const n = validate();
    if (!n) return input.focus();
    applyDuration(target,n);
    durationDialog.close();
  };
  durationDialog.showModal();
  input.focus();
  input.select();
}

function timerView() {
  return `<section class="timer-page">
    <div class="timer-card">
      ${art(7)}
      <h1>${t('free')}</h1><p>${t('timerInfo')}</p>
      <div class="time-picker">
        ${iconButton('less','minus',t('less'))}
        <output id="timer-value" aria-live="polite"></output>
        ${iconButton('more','plus',t('more'))}
      </div>
      <input type="range" min="1" max="120" step="1" aria-label="${t('duration')}" id="timer-range">
      ${timeChips('preset',timerMinutes)}
      ${primary('start-timer',t('setTimer'))}
      ${soundButton()}
    </div></section>`;
}

function updateTimerMinutes(n) {
  timerMinutes = Math.max(1,Math.min(maxMinutes,n));
  $('#timer-value').textContent = formatTime(timerMinutes*60);
  $('#timer-value').classList.toggle('long-time',timerMinutes>=60);
  if (timerMinutes>Number($('#timer-range').max)) $('#timer-range').max=timerMinutes;
  $('#timer-range').value = timerMinutes;
  $('#timer-range').setAttribute('aria-valuetext',mins(timerMinutes));
  $('[data-act=less]').disabled = timerMinutes===1;
  $('[data-act=more]').disabled = timerMinutes===maxMinutes;
  markDuration('preset',timerMinutes);
}


function showPanel(type, title, body) {
  panel.className = type;
  panel.innerHTML = `${dismiss()}<h2 id="panel-heading">${title}</h2>${body}`;
  if (!panel.open) panel.showModal();
  panel.scrollTop=0;
}

function practicePanel(id) {
  const p = byId(id);
  detailMinutes = p.minutes;
  showPanel('practice', `${art(lang.list.indexOf(p))}<span>${p.name}</span>`,`
    <p>${p.summary}</p>
    <p class="prepare">${p.prepare}</p>
    <details ${p.id==='walk'?'open':''}>
      <summary>${icon('book',18)}${t('steps')}${icon('down',16)}</summary>
      <ol>${p.steps.map(s=>`<li><strong>${s.title}</strong><p>${s.text}</p></li>`).join('')}</ol>
    </details>
    <div class="tip">${icon('leaf',19)}<p>${p.tip}</p></div>
    <div class="duration-line"><strong>${t('duration')}</strong>${soundButton()}</div>
    ${timeChips('duration',detailMinutes)}
    <button class="primary full" data-act="start" data-id="${id}">${icon('play')}${t('start')}</button>`);
}

function guidePanel() {
  showPanel('guide-panel',t('guide'),`
    <ol>${[1,2,3].map(i=>`<li><strong>${t('hint'+i)}</strong><p>${t('intro'+i)}</p></li>`).join('')}</ol>
    ${primary('close',t('done'),'check')}`);
}

function localVoice() {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return null;
  const available = speechSynthesis.getVoices().filter(v=>v.localService);
  return available.find(v=>v.lang===lang.locale) ||
    available.find(v=>v.lang.toLowerCase().split(/[-_]/)[0] === lang.code);
}
function guideKey() {
  return lang.code + (prefs.speakers[lang.code]==='male' ? '-male' : '');
}
function settingsPanel() {
  const switches = ['sound','voice','largeText','reducedMotion'].map(key=>{
    const hint = key==='sound' ? t('bellInfo') : key==='voice' ? t('voiceHint') : '';
    const row = `<label class="toggle">
      <span>${t(key)}${hint?`<small>${hint}</small>`:''}</span>
      <input type="checkbox" role="switch" data-pref="${key}" ${prefs[key]?'checked':''}>
    </label>`;
    if (key!=='voice') return row;
    return `<div class="voice-setting">${row}
      <div class="voice-controls">
        <div class="voice-select">
          <select id="guide-voice" aria-label="${t('narrator')}">
            ${['female','male'].map(v=>`<option value="${v}" ${prefs.speakers[lang.code]===v?'selected':''}>${t(v)}</option>`).join('')}
          </select>
          ${icon('down',17)}
        </div>
        <button data-act="preview-voice" class="text-button">${icon('play',16)}${t('previewVoice')}</button>
      </div>
      <p id="voice-status" role="status"></p>
    </div>`;
  }).join('');
  showPanel('settings-panel',t('settings'),`
    ${switches}
    <p class="footnote">${storageNote()}${window.HumanPageViews ? '<br>'+t('views') : ''}</p>
    ${onlineEdition ? `<section class="device-tools">
      <p class="footnote" role="status" id="offline-ready" ${cached?'':'hidden'}>${t('ready')}</p>
      <button data-act="install" class="secondary" ${installPrompt?'':'hidden'}>${icon('plus',18)}${t('install')}</button>
      <a class="text-button" href="./Human%20OS.html" download="Human OS.html">${t('download')}</a>
    </section>` : ''}
    ${primary('close',t('done'),'check')}`);
}

function previewVoice(button) {
  if (button.dataset.playing==='true') return audio.stopNarration();
  audio.narrate(guideKey(),'breath',0,state=>{
    const playing = state==='playing' || state==='loading';
    button.dataset.playing = String(playing);
    button.innerHTML = icon(playing?'pause':'play',16)+t(playing?'stopPreview':'previewVoice');
    const status = $('#voice-status');
    if (status) status.textContent = state==='loading' ? t('loadingVoice') : state==='error' ? t('noVoice') : '';
  });
}
panel.addEventListener('close',()=>{
  if (!session && !panel.open && panel.classList.contains('settings-panel')) audio.stopNarration();
});

function soundPanel() {
  const options = ['off','forest','rain','sea','bells','music'];
  const symbols = {off:'mute',bells:'bell'};
  sounds.innerHTML = `${dismiss()}<h2 id="sound-heading">${t('sounds')}</h2>
    <p class="listen">${t(session?'switchSound':'listen')}</p>
    <div class="sound-options">${options.map(m=>`
      <button data-act="ambience" data-mode="${m}">
        ${icon(symbols[m]||m,23)}<span>${t(m)}</span>
      </button>`).join('')}
    </div>
    <div class="own-sound">
      <input hidden id="sound-file" type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" aria-label="${t('chooseFile')}">
      <button class="file-choice" data-mode="file" data-act="file">
        ${icon('file',22)}<span id="file-title"></span>
      </button>
      <p class="file-hint">${t('fileHelp')}</p>
      <div class="file-controls" hidden>
        <button class="text-button" data-act="replace-file">${icon('edit',16)}${t('changeFile')}</button>
        <button class="text-button" data-act="forget-file">${icon('x',16)}${t('removeFile')}</button>
      </div>
      <label class="toggle loop-file" hidden>
        <span>${t('loopFile')}</span>
        <input type="checkbox" role="switch" data-pref="loopFile" ${prefs.loopFile?'checked':''}>
      </label>
    </div>
    <p role="alert" id="audio-error"></p>
    <label class="volume">${icon('sound',20)}
      <input aria-label="${t('volume')}" id="volume" type="range" value="${volume}" min="0" max="100">
      <output for="volume">${volume}%</output></label>
    ${primary('close',t('done'),'check')}`;
  refreshSound();
  sounds.showModal();
  sounds.scrollTop=0;
}

function refreshSound() {
  if ($('#file-title')) {
    // User-provided filenames are displayed as text, never HTML.
    $('#file-title').textContent=audioFile ? audioFile.name : t('chooseFile');
    $('.file-hint').hidden=!!audioFile;
    $('.file-controls').hidden=!audioFile;
    $('.loop-file').hidden=ambience!=='file';
  }
  $$('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===ambience));
  $$('.sound-button').forEach(b=>{
    b.dataset.on = ambience!=='off';
    b.querySelector('span').textContent=soundText();
    b.setAttribute('aria-label', t('sounds')+' · '+t(ambience));
  });
}

function soundProblem(file) {
  audio.setAmbience('off');
  ambience='off';
  if (file) audioFile=null;
  prefs=store.updateSettings({ambience:'off'});
  refreshSound();
  if (sounds.open) $('#audio-error').textContent=t(file?'fileError':'noAudio');
  else if (session && $('#player-error')) $('#player-error').textContent=t(file?'fileError':'noAudio');
}

function playSound(mode) {
  if ($('#audio-error')) $('#audio-error').textContent='';
  if ($('#player-error')) $('#player-error').textContent='';
  const success = mode==='file' ? audio.setFile(audioFile) : audio.setAmbience(mode);
  if (!success) {
    soundProblem(mode==='file');
    return false;
  }
  return true;
}

function selectSound(mode) {
  if (!playSound(mode)) return;
  ambience=mode;
  // Only the built-in sound ID and settings persist. A local file lives in this tab.
  prefs=store.updateSettings({ambience:mode==='file'?'off':mode});
  refreshSound();
}

window.addEventListener('human-audio-error',()=>soundProblem(ambience==='file'));
sounds.addEventListener('close',()=>{
  if (!session) audio.setAmbience('off');
  else if (session.paused) audio.setPaused(true);
});

// Countdown time is derived from an absolute deadline so throttled tabs do not drift.
function stopDeviceVoice() {
  if (session?.speaking) {
    window.speechSynthesis?.cancel();
    session.speaking=false;
  }
}
function deviceVoice(step) {
  const voice = localVoice();
  if (!voice) return false;
  const speech = new SpeechSynthesisUtterance(step.text);
  speech.voice=voice;
  speech.lang=voice.lang;
  speech.rate=0.87;
  session.speaking=true;
  window.speechSynthesis.speak(speech);
  return true;
}
function readStep(step) {
  if (!prefs.voice) return;
  stopDeviceVoice();
  const current=session;
  const index=current.step;
  audio.narrate(guideKey(),current.id,index,state=>{
    if (session!==current || current.step!==index) return;
    const note=$('#guide-status');
    if (!note) return;
    note.textContent=state==='loading' ? t('loadingVoice') : '';
    if (state==='error' && !current.paused && !deviceVoice(step)) note.textContent=t('noVoice');
  });
}
async function keepAwake() {
  if (!navigator.wakeLock || document.hidden || wakeLock || !session || session.paused || session.id==='sleep') return;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!session || session.paused || wakeLock || session.id==='sleep') return lock.release();
    wakeLock=lock;
    lock.addEventListener('release',()=>{ if (wakeLock===lock) wakeLock=null; });
  } catch { /* The countdown still works without a screen lock. */ }
}
function releaseScreen() {
  if (wakeLock) wakeLock.release().catch(()=>{});
  wakeLock=null;
}
function startSession(id, minutes) {
  if (panel.open) panel.close();
  const practice = byId(id);
  const ms = minutes*60000;
  if (prefs.sound && id!=='sleep') audio.unlock();
  session = {id, practice, ms, remaining:ms, deadline:Date.now()+ms, step:-1, paused:false, confirming:false};
  player.className='session';
  player.innerHTML=`${iconButton('leave','x',t('quit'),'dismiss')}
    <h2 id="player-heading">${practice?.name||t('free')}</h2>
    <div class="circle">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle cx="100" cy="100" r="96" stroke="#dfede4"/>
        <circle id="progress" cx="100" cy="100" r="96" pathLength="1" stroke-dasharray="1" stroke-linecap="round" stroke="currentColor"/>
      </svg>
      <time role="timer" id="remaining">${formatTime(minutes*60)}</time><span id="clock-label">${t('remaining')}</span>
    </div>
    <div id="instruction" aria-live="polite" aria-atomic="true"></div>
    <div class="player-actions">
      <button data-act="pause" class="primary" autofocus>${icon('pause')}${t('pause')}</button>
      ${soundButton()}
      <p id="guide-status" role="status"></p>
      <p id="player-error" role="alert"></p>
    </div>
    <div class="stop-check" hidden>
      <h3>${t('leave')}</h3><p>${t('leaveInfo')}</p>
      <div class="pair"><button class="secondary" data-act="quit">${t('quit')}</button>${primary('continue',t('resume'))}</div>
    </div>`;
  if (!player.open) player.showModal();
  player.scrollTop=0;
  playSound(ambience);
  tick();
  clearInterval(interval);
  interval=setInterval(tick,250);
  keepAwake();
}

function tick() {
  if (!session || session.paused) return;
  const s = session;
  s.remaining=Math.max(0, Math.min(s.ms, s.deadline-Date.now()));
  if (s.remaining<=0) return finishSession();
  const time = formatTime(Math.ceil(s.remaining/1000));
  $('#remaining').classList.toggle('long-time',time.length>5);
  if ($('#remaining').textContent!==time) $('#remaining').textContent=time;
  $('#progress').style.strokeDashoffset=1-s.remaining/s.ms;
  const index = s.practice ? Math.min(3,Math.floor((1-s.remaining/s.ms)*4)) : 0;
  if (s.step===index) return;
  s.step=index;
  const step=s.practice?.steps[index];
  $('#instruction').innerHTML=step?
    `<small>${t('step',index+1)}</small><h3>${step.title}</h3><p>${step.text}</p>`:
    `<p>${t('timerInfo')}</p>`;
  if (step) readStep(step);
}

function setPaused(paused) {
  if (paused) {
    tick();
    if (!session) return;
    stopDeviceVoice();
    releaseScreen();
    clearInterval(interval);
  } else {
    session.deadline=Date.now()+session.remaining;
    interval=setInterval(tick,250);
  }
  session.paused=paused;
  audio.pauseNarration(paused);
  if (!audio.setPaused(paused)) soundProblem(ambience==='file');
  if (!paused) keepAwake();
  $('#clock-label').textContent=t(paused?'paused':'remaining');
  player.classList.toggle('paused',paused);
  $('[data-act=pause]').innerHTML=icon(paused?'play':'pause')+t(paused?'resume':'pause');
}

function confirmExit(show) {
  if (!session) return;
  if (show && !session.paused) setPaused(true);
  if (!session) return;
  session.confirming=show;
  $('.stop-check').hidden=!show;
  $('.player-actions').hidden=show;
  $('#instruction').hidden=show;
  if (!show) setPaused(false);
  $(show?'[data-act=continue]':'[data-act=pause]').focus();
}

function cleanUp() {
  clearInterval(interval);
  releaseScreen();
  stopDeviceVoice();
  audio.stopNarration();
  audio.setAmbience('off');
  session=null;
}

function finishSession() {
  const {id,practice,ms}=session;
  const minutes=ms/60000;
  cleanUp();
  if (sounds.open) sounds.close();
  store.complete(id,ms/1000);
  if (prefs.sound && id!=='sleep') audio.chime();
  render();
  player.className='finished';
  player.innerHTML=`${dismiss()}<div class="success">${icon('check',40)}</div>
    <h2 id="player-heading">${t('complete')}</h2>
    <p>${practice?.name||t('free')} · ${mins(minutes)}</p>
    ${store.isPersistent()?'':`<p class="footnote">${storageNote()}</p>`}
    ${primary('close',t('done'),'check')}
    <button class="text-button" data-act="repeat" data-id="${id}" data-min="${minutes}">${icon('reset',17)}${t('again')}</button>`;
  player.scrollTop=0;
  $('#player .primary').focus();
}


function closeDialog(d) {
  if (d===player && session) {
    confirmExit(!session.confirming);
  } else {
    d.close();
  }
}
[panel,player,sounds,durationDialog].forEach(d=>{
  d.addEventListener('cancel', e=>{e.preventDefault();closeDialog(d);});
  d.addEventListener('click', e=>{
    if (e.target!==d) return;
    const r=d.getBoundingClientRect();
    if (e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom) closeDialog(d);
  });
});

document.addEventListener('click',e=>{
  const button=e.target.closest('[data-act]');
  if (!button) return;
  const {act,id,min,mode}=button.dataset;
  switch (act) {
    case 'guide': guidePanel(); break;
    case 'settings': settingsPanel(); break;
    case 'preview-voice': previewVoice(button); break;
    case 'install':
      if (installPrompt) {
        const request=installPrompt;
        installPrompt=null;
        button.hidden=true;
        request.prompt().catch(()=>{});
      }
      break;
    case 'practice': practicePanel(id); break;
    case 'sounds': soundPanel(); break;
    case 'ambience': selectSound(mode); break;
    case 'file':
    case 'replace-file':
      if (act==='file' && audioFile) selectSound('file');
      else {
        // Unlock during the tap, before the system picker takes focus.
        audio.unlock();
        $('#sound-file').click();
      }
      break;
    case 'forget-file':
      if (ambience==='file') selectSound('off');
      audioFile=null;
      refreshSound();
      break;
    case 'custom': customDuration(button.dataset.for); break;
    case 'duration':
    case 'preset': applyDuration(act,Number(min)); break;
    case 'quick': startSession('breath',quickMinutes); break;
    case 'start': startSession(id,detailMinutes); break;
    case 'less': updateTimerMinutes(timerMinutes-1); break;
    case 'more': updateTimerMinutes(timerMinutes+1); break;
    case 'start-timer': startSession('timer',timerMinutes); break;
    case 'repeat': startSession(id,Number(min)); break;
    case 'pause': setPaused(!session.paused); break;
    case 'leave': closeDialog(player); break;
    case 'continue': confirmExit(false); break;
    case 'quit': cleanUp(); player.close(); break;
    case 'close': closeDialog(button.closest('dialog')); break;
    case 'clear':
      showPanel('clear-panel',t('clear'),`<p>${t('confirmClear')}</p>
        <div class="pair"><button class="secondary" data-act="close">${t('cancel')}</button>
        <button class="danger" data-act="remove">${t('clear')}</button></div>`);
      break;
    case 'remove': store.clearHistory(); panel.close(); render(); break;
  }
});
document.addEventListener('input',e=>{
  const el=e.target;
  if (el.id==='timer-range') updateTimerMinutes(Number(el.value));
  if (el.id==='volume') {
    volume=Number(el.value);
    audio.setVolume(volume/100);
    $('.volume output').textContent=volume+'%';
  }
});
document.addEventListener('change',e=>{
  const el=e.target;
  if (el.hasAttribute('data-lang')) {
    lang=languages.find(l=>l.code===el.value);
    try { localStorage.setItem(languageKey,lang.code); } catch {}
    render();
    $('[data-lang]').focus({preventScroll:true});
  } else if (el.id==='quick-time') {
    if (el.value==='custom') {
      el.value=String(quickMinutes);
      customDuration('quick');
    } else applyDuration('quick',Number(el.value));
  } else if (el.id==='sound-file') {
    const file=el.files[0];
    el.value='';
    if (file && sounds.open) {
      audioFile=file;
      selectSound('file');
    }
  } else if (el.id==='volume') {
    prefs=store.updateSettings({volume});
  } else if (el.id==='guide-voice') {
    prefs=store.updateSettings({speakers:{[lang.code]:el.value}});
    const preview=$('[data-act=preview-voice]');
    $('#voice-status').textContent='';
    if (preview.dataset.playing==='true') {
      audio.stopNarration();
      previewVoice(preview);
    } else if (prefs.voice) audio.loadGuide(guideKey()).catch(()=>{});
  } else if (el.dataset.pref) {
    prefs=store.updateSettings({[el.dataset.pref]:el.checked});
    if (el.dataset.pref==='voice') {
      if (prefs.voice) audio.loadGuide(guideKey()).catch(()=>{});
      else audio.stopNarration();
    }
    if (el.dataset.pref==='loopFile') audio.setLoop(prefs.loopFile);
    applySettings();
  }
});
window.addEventListener('hashchange',()=>{
  if (durationDialog.open) durationDialog.close();
  if (sounds.open && !session) sounds.close();
  if (panel.open) panel.close();
  render();
  window.scrollTo(0,0);
});
window.addEventListener('storage',()=>{ if (!session && !panel.open) render(); });
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden) {
    if (session) { tick(); keepAwake(); }
    else if (!panel.open && !sounds.open && !player.open && !durationDialog.open && route()!=='timer') render();
  }
});
render();
if (onlineEdition) {
  window.addEventListener('beforeinstallprompt', event=>{
    event.preventDefault();
    installPrompt=event;
    const button=$('[data-act=install]');
    if (button) button.hidden=false;
  });
  window.addEventListener('appinstalled', ()=>{
    installPrompt=null;
    const button=$('[data-act=install]');
    if (button) button.hidden=true;
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js')
      .then(()=>navigator.serviceWorker.ready)
      .then(()=>{
        cached=true;
        if ($('#offline-ready')) $('#offline-ready').hidden=false;
      }).catch(()=>{ /* The standalone download is still available. */ });
  }
}


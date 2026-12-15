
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
const languageKey = 'human-os:language';
const onlineEdition = ['https:','http:'].includes(location.protocol) && !!document.querySelector('link[rel=manifest]');
let installPrompt = null, cached = false;
let lang = languages[0];
try { lang = languages.find(l => l.code === localStorage.getItem(languageKey)) || lang; } catch {}
let prefs = store.getSettings();
let quickMinutes = 3, timerMinutes = 5, detailMinutes;
let ambience = 'off', volume = 45;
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
const formatTime = n => clipTime(Math.floor(n / 60)) + ':' + clipTime(n % 60);
const soundText = () => t(ambience === 'off' ? 'sounds' : ambience);
const soundButton = () => `<button class="sound-button" data-act="sounds" aria-haspopup="dialog" data-on="${ambience!=='off'}">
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
          <select aria-label="${t('duration')}" id="quick-time">${[1,3,5,10,15].map(n=>`<option value="${n}" ${quickMinutes===n?'selected':''}>${mins(n)}</option>`).join('')}</select>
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

function timeChips(action, list, selected) {
  return `<div class="chips">${list.map(n =>
    `<button data-act="${action}" data-min="${n}" aria-pressed="${selected===n}">${mins(n)}</button>`).join('')}</div>`;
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
      <input type="range" min="1" max="60" step="1" aria-label="${t('duration')}" id="timer-range">
      ${timeChips('preset',[1,5,10,15,30],timerMinutes)}
      ${primary('start-timer',t('setTimer'))}
      ${soundButton()}
    </div></section>`;
}

function updateTimerMinutes(n) {
  timerMinutes = Math.max(1,Math.min(60,n));
  $('#timer-value').textContent = formatTime(timerMinutes*60);
  $('#timer-range').value = timerMinutes;
  $('#timer-range').setAttribute('aria-valuetext',mins(timerMinutes));
  $('[data-act=less]').disabled = timerMinutes===1;
  $('[data-act=more]').disabled = timerMinutes===60;
  $$('[data-act=preset]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.min)===timerMinutes));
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
    ${timeChips('duration',[1,3,5,10],detailMinutes)}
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
function settingsPanel() {
  const voice = localVoice();
  const switches = ['sound','voice','largeText','reducedMotion'].map(key=>{
    const disabled = key==='voice' && !voice;
    const hint = disabled ? t('noVoice') : key==='sound' ? t('bellInfo') : '';
    return `<label class="toggle">
      <span>${t(key)}${hint?`<small>${hint}</small>`:''}</span>
      <input type="checkbox" role="switch" data-pref="${key}" ${prefs[key] && !disabled?'checked':''} ${disabled?'disabled':''}>
    </label>`;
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

function soundPanel() {
  sounds.innerHTML = `${dismiss()}<h2 id="sound-heading">${t('sounds')}</h2>
    <div class="sound-options">${['off','forest','rain','sea'].map(m=>`
      <button data-act="ambience" data-mode="${m}" aria-pressed="${m===ambience}">
      ${icon(m==='off'?'mute':m,24)}${t(m)}</button>`).join('')}</div>
    <label class="volume">${icon('sound',20)}
      <input aria-label="${t('volume')}" id="volume" type="range" value="${volume}" min="0" max="100">
      <output>${volume}%</output></label>
    <p role="alert" id="audio-error"></p>
    ${primary('close',t('done'),'check')}`;
  sounds.showModal();
}
function setAmbience(mode) {
  if (!audio.setAmbience(mode)) {
    if ($('#audio-error')) $('#audio-error').textContent=t('noAudio');
    return;
  }
  ambience = mode;
  $$('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
  $$('.sound-button').forEach(b=>{
    b.dataset.on = mode!=='off';
    b.querySelector('span').textContent=soundText();
  });
}

// Countdown time is derived from an absolute deadline so throttled tabs do not drift.
function quiet() {
  if (session?.speaking) {
    window.speechSynthesis?.cancel();
    session.speaking=false;
  }
}
function readStep(step) {
  if (!prefs.voice) return;
  const voice = localVoice();
  if (!voice) return;
  quiet();
  const speech = new SpeechSynthesisUtterance(`${step.title}. ${step.text}`);
  speech.voice=voice;
  speech.lang=voice.lang;
  speech.rate=0.95;
  session.speaking=true;
  window.speechSynthesis.speak(speech);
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
    </div>
    <div class="stop-check" hidden>
      <h3>${t('leave')}</h3><p>${t('leaveInfo')}</p>
      <div class="pair"><button class="secondary" data-act="quit">${t('quit')}</button>${primary('continue',t('resume'))}</div>
    </div>`;
  if (!player.open) player.showModal();
  player.scrollTop=0;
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
    quiet();
    releaseScreen();
    clearInterval(interval);
  } else {
    session.deadline=Date.now()+session.remaining;
    interval=setInterval(tick,250);
  }
  session.paused=paused;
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
  quiet();
  setAmbience('off');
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
[panel,player,sounds].forEach(d=>{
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
    case 'ambience': setAmbience(mode); break;
    case 'duration':
      detailMinutes=Number(min);
      $$('[data-act=duration]').forEach(b=>b.setAttribute('aria-pressed',b===button));
      break;
    case 'quick': startSession('breath',quickMinutes); break;
    case 'start': startSession(id,detailMinutes); break;
    case 'less': updateTimerMinutes(timerMinutes-1); break;
    case 'more': updateTimerMinutes(timerMinutes+1); break;
    case 'preset': updateTimerMinutes(Number(min)); break;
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
    quickMinutes=Number(el.value);
    $('.quick-time span').textContent=mins(quickMinutes);
  } else if (el.dataset.pref) {
    prefs=store.updateSettings({[el.dataset.pref]:el.checked});
    applySettings();
  }
});
window.addEventListener('hashchange',()=>{
  if (panel.open) panel.close();
  render();
  window.scrollTo(0,0);
});
window.addEventListener('storage',()=>{ if (!session && !panel.open) render(); });
document.addEventListener('visibilitychange',()=>{
  if (!document.hidden) {
    if (session) { tick(); keepAwake(); }
    else if (!panel.open && !sounds.open && !player.open && route()!=='timer') render();
  }
});
window.speechSynthesis?.getVoices();
window.speechSynthesis?.addEventListener?.('voiceschanged',()=>{
  if (panel.open && panel.classList.contains('settings-panel')) settingsPanel();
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


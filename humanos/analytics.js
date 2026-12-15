// GoatCounter's tracking pixel. Only the three public page names can be sent.
(() => {
  'use strict';
  const endpoint = document.currentScript?.dataset.goatcounter;
  const github = location.origin === 'https://a10u.github.io';
  if (!endpoint || (!github && location.origin !== 'https://human-os-mindful.brainy-pine-0042.chatgpt.site')) return;
  if (github && !['/humanos/', '/humanos/index.html'].includes(location.pathname)) return;
  if (window.top !== window || navigator.doNotTrack === '1' || navigator.globalPrivacyControl) return;
  window.HumanPageViews = true;

  let lastPath;
  function pageView() {
    if (document.hidden || document.prerendering || navigator.onLine === false) return;
    const hash = location.hash;
    const path = hash === '#timer' ? '/timer' : hash === '#history' ? '/history' : '/';
    if (path === lastPath) return;
    lastPath = path;
    const url = new URL(endpoint);
    // Keep the original site's historical paths and label the GitHub Pages views.
    url.searchParams.set('p', github ? 'a10u.github.io/humanos' + path : path);
    url.searchParams.set('rnd', Math.random().toString(36).slice(2));
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    image.src = url.href;
  }
  window.addEventListener('hashchange', pageView);
  document.addEventListener('visibilitychange', pageView);
  document.addEventListener('prerenderingchange', pageView);
  pageView();
})();

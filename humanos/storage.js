(() => {
  'use strict';

  const settingsKey = 'human-os:settings:v1';
  const historyKey = 'human-os:history:v1';
  const defaults = {
    sound: true, voice: false, largeText: false, reducedMotion: false,
    ambience: 'off', volume: 45, loopFile: true,
    speakers: {en:'female', th:'female', zh:'female', ja:'female'}
  };
  const cache = new Map();
  const unsaved = new Set();
  let storage;
  let writable = false;

  try {
    storage = window.localStorage;
    storage.setItem('human-os:probe', '1');
    storage.removeItem('human-os:probe');
    writable = true;
  } catch {
    // Even if the quota is full, previously saved data may still be readable.
  }

  function read(key) {
    if (storage && !unsaved.has(key)) {
      try {
        cache.set(key, storage.getItem(key));
      } catch {
        writable = false;
      }
    }
    try {
      return JSON.parse(cache.get(key) ?? 'null');
    } catch {
      return null;
    }
  }

  function write(key, value) {
    const json = value === null ? null : JSON.stringify(value);
    cache.set(key, json);
    try {
      if (json === null) storage.removeItem(key);
      else storage.setItem(key, json);
      unsaved.delete(key);
      writable = true;
    } catch {
      // Keep changes in this tab without replacing them with an older saved copy.
      unsaved.add(key);
      writable = false;
    }
  }

  function settingsWith(base, changes) {
    const result = { ...base, speakers: { ...base.speakers } };
    for (const code of Object.keys(defaults.speakers)) {
      const choice = changes?.speakers?.[code];
      if (choice === 'female' || choice === 'male') result.speakers[code] = choice;
    }
    for (const key of Object.keys(defaults)) {
      if (typeof defaults[key] === 'boolean' && typeof changes?.[key] === 'boolean') result[key] = changes[key];
    }
    if (['off','forest','rain','sea','bells','music'].includes(changes?.ambience)) result.ambience = changes.ambience;
    if (Number.isInteger(changes?.volume) && changes.volume >= 0 && changes.volume <= 100) result.volume = changes.volume;
    return result;
  }

  function getSettings() {
    return settingsWith(defaults, read(settingsKey));
  }

  function updateSettings(partial) {
    const settings = settingsWith(getSettings(), partial);
    write(settingsKey, settings);
    return settings;
  }

  function validRecord(record) {
    if (!record || typeof record.id !== 'string' || !record.id.trim()) return false;
    if (record.id !== 'timer' && Array.isArray(window.HUMAN_PRACTICES) &&
        !window.HUMAN_PRACTICES.some(practice => practice.id === record.id)) return false;
    return Number.isFinite(record.seconds) && record.seconds > 0 &&
      Number.isSafeInteger(record.at) && record.at >= 0 && record.at <= 8640000000000000;
  }

  function history() {
    const records = read(historyKey);
    if (!Array.isArray(records)) return [];
    return records.filter(validRecord)
      .map(({ id, seconds, at }) => ({ id, seconds, at }))
      .sort((a, b) => b.at - a.at);
  }

  function complete(id, seconds, at = Date.now()) {
    const record = { id, seconds, at };
    if (!validRecord(record)) return null;
    write(historyKey, [record, ...history()]);
    return record;
  }

  window.HumanStore = Object.freeze({
    getSettings,
    updateSettings,
    complete,
    history,
    clearHistory: () => write(historyKey, null),
    isPersistent: () => writable && unsaved.size === 0
  });
})();

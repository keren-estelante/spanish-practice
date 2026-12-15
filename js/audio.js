// Spanish audio with the browser's speech synthesis.
// Always a real Spanish voice (es-ES first, then any es-*; natural voices first). Never the default voice.

const state = { loaded: false, failed: false };

export function spanishVoice() {
  const all = (window.speechSynthesis && window.speechSynthesis.getVoices()) || [];
  const es = all.filter(v => /^es([-_]|$)/i.test(v.lang));
  const rank = v => (/^es[-_]ES$/i.test(v.lang) ? 0 : 2) + (/google|natural|online|neural|premium|enhanced/i.test(v.name) ? 0 : 1);
  return es.sort((a, b) => rank(a) - rank(b))[0] || null;
}

/** Load the voice list early (it arrives asynchronously on Chrome). */
export function probeVoices() {
  return new Promise(resolve => {
    const done = () => { if (!state.loaded) { state.loaded = true; resolve(); } };
    try {
      const s = window.speechSynthesis;
      if (!s) return done();
      if (s.getVoices().length) return done();
      s.addEventListener('voiceschanged', done, { once: true });
      setTimeout(done, 1500);
    } catch (e) { done(); }
  });
}

/** Why audio can't play here, or null when it can. */
export function audioIssue() {
  try {
    const s = window.speechSynthesis;
    if (!s || typeof SpeechSynthesisUtterance === 'undefined') return 'viewer';
    if (!s.getVoices().length) return state.loaded ? 'viewer' : null;
    const v = spanishVoice();
    const phone = /Android|iPhone|iPad/i.test(navigator.userAgent || '');
    if (!v) return phone ? 'phone' : 'computer';
    if (!v.localService && navigator.onLine === false) return 'offline';
    if (state.failed) return 'failed';
    return null;
  } catch (e) { return 'viewer'; }
}

export const AUDIO_MSG = {
  viewer: "Audio doesn't work in this viewer. Open in Chrome.",
  phone: "Add Spanish in your phone's Settings → Text-to-speech.",
  computer: 'No Spanish voice on this computer. Open in Chrome.',
  offline: 'Spanish audio needs the internet here. Check your connection.',
  failed: "Couldn't play the audio. Try again."
};

/** A failed playback: the next tap retries. */
export const clearFailure = () => { state.failed = false; };

/** Read Spanish aloud. Silent (no fallback voice) when audio can't play. onFail is called if playback errors. */
export function say(text, onFail) {
  try {
    if (audioIssue()) return false;
    const s = window.speechSynthesis, v = spanishVoice();
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = v; u.lang = v.lang; u.rate = 0.9;
    u.onerror = e => {
      if (e && (e.error === 'interrupted' || e.error === 'canceled')) return;
      state.failed = true;
      if (onFail) onFail();
    };
    s.speak(u);
    return true;
  } catch (e) { return false; }
}

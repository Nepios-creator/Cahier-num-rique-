/* Lecture audio native (APK) : remplace speechSynthesis du WebView (muet) par le moteur Android TextToSpeech. Sans effet dans le navigateur / PWA. */
(function () {
  'use strict';
  try {
    var C = window.Capacitor;
    if (!C || typeof C.isNativePlatform !== 'function' || !C.isNativePlatform()) return;
    if (window.__cnTtsNative) return; window.__cnTtsNative = 1;
    var P = function () { return C.Plugins && C.Plugins.Tts; };

    function Utt(text) {
      this.text = text === undefined ? '' : String(text);
      this.lang = ''; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null;
      this.onstart = this.onend = this.onerror = this.onpause = this.onresume = this.onboundary = null;
      this._l = {};
    }
    Utt.prototype.addEventListener = function (t, f) { (this._l[t] = this._l[t] || []).push(f); };
    Utt.prototype.removeEventListener = function (t, f) { var a = this._l[t] || []; var i = a.indexOf(f); if (i >= 0) a.splice(i, 1); };
    function fire(u, t, err) {
      var e = { type: t, target: u, utterance: u, charIndex: 0, elapsedTime: 0, name: '', error: err || '' };
      try { var h = u['on' + t]; if (h) h.call(u, e); } catch (_) {}
      (u._l[t] || []).slice().forEach(function (f) { try { f.call(u, e); } catch (_) {} });
    }

    var LANGS = [['fr-FR', 'français'], ['fr-CD', 'français (RDC)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['es-ES', 'español'], ['pt-PT', 'português'], ['de-DE', 'Deutsch'], ['it-IT', 'italiano'], ['ar-SA', 'العربية'], ['nl-NL', 'Nederlands']];
    var VOICES = LANGS.map(function (l, i) { return { name: 'Voix du téléphone – ' + l[1], lang: l[0], default: i === 0, localService: true, voiceURI: 'native-' + l[0] }; });

    var Q = [], cur = null, chunks = [], idx = 0, paused = false, uid = 0, curId = '', started = false;

    function split(t) {
      t = String(t || '').replace(/\s+/g, ' ').trim();
      if (!t) return [];
      var parts = t.match(/[^.!?;:\n]+[.!?;:]*\s*/g) || [t], out = [], b = '';
      parts.forEach(function (p) {
        if ((b + p).length > 280 && b) { out.push(b.trim()); b = ''; }
        b += p;
        while (b.length > 600) { out.push(b.slice(0, 600)); b = b.slice(600); }
      });
      if (b.trim()) out.push(b.trim());
      return out;
    }
    function langOf(u) { return u.lang || (u.voice && u.voice.lang) || 'fr-FR'; }

    function next() {
      if (paused) return;
      cur = Q.shift();
      S.pending = Q.length > 0;
      if (!cur) { S.speaking = false; return; }
      chunks = split(cur.text); idx = 0; started = false; S.speaking = true;
      run();
    }
    function finish(err) {
      var u = cur; cur = null; curId = ''; chunks = [];
      if (u) fire(u, err ? 'error' : 'end', err);
      if (err) Q = [];
      next();
    }
    function run() {
      if (!cur) return;
      if (idx >= chunks.length) return finish();
      var p = P();
      if (!p) return finish('synthesis-unavailable');
      var id = 't' + (++uid); curId = id;
      var u = cur;
      var r = Math.max(0.3, Math.min(3, Number(u.rate) || 1)), pt = Math.max(0.3, Math.min(2, Number(u.pitch) || 1));
      Promise.resolve(p.speak({ text: chunks[idx], lang: langOf(u), rate: r, pitch: pt, id: id })).catch(function () {
        if (curId === id) finish('synthesis-failed');
      });
    }

    function hook() {
      var p = P(); if (!p || !p.addListener || hook.done) return;
      hook.done = 1;
      p.addListener('ttsStart', function (e) {
        if (!cur || !e || e.id !== curId || started) return;
        started = true; fire(cur, 'start');
      });
      p.addListener('ttsEnd', function (e) {
        if (!cur || !e || e.id !== curId) return;
        idx++; run();
      });
      p.addListener('ttsError', function (e) {
        if (!cur || !e || e.id !== curId) return;
        finish('synthesis-failed');
      });
    }

    var S = {
      speaking: false, pending: false, paused: false, onvoiceschanged: null,
      getVoices: function () { return VOICES.slice(); },
      speak: function (u) { hook(); if (!u) return; Q.push(u); S.pending = true; if (!cur && !paused) next(); },
      cancel: function () {
        Q = []; cur = null; curId = ''; chunks = []; paused = false; S.paused = false; S.speaking = false; S.pending = false;
        try { var p = P(); if (p) p.stop(); } catch (_) {}
      },
      pause: function () {
        if (!cur || paused) return;
        paused = true; S.paused = true; curId = '';
        try { var p = P(); if (p) p.stop(); } catch (_) {}
        fire(cur, 'pause');
      },
      resume: function () {
        if (!paused) return;
        paused = false; S.paused = false;
        if (cur) { fire(cur, 'resume'); run(); } else next();
      },
      addEventListener: function () {}, removeEventListener: function () {}
    };

    function put(k, v) {
      try { Object.defineProperty(window, k, { value: v, configurable: true, writable: true }); }
      catch (e) { try { window[k] = v; } catch (_) {} }
    }
    put('speechSynthesis', S);
    put('SpeechSynthesisUtterance', Utt);
    put('SpeechSynthesisVoice', function () {});
    window.__cnTtsNativeS = S;
  } catch (e) {}
})();

/* Lecture audio native (APK) : le moteur Android TextToSpeech remplace speechSynthesis du WebView.
   La file d'attente et la voix sont gérées côté Android (service au premier plan) : la lecture continue écran éteint
   ou application en arrière-plan, et utilise les voix « en ligne » de meilleure qualité quand la connexion existe.
   Sans effet dans le navigateur / PWA. */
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

    var MAP = {}, uid = 0, noted = '';
    function upd() { var n = 0, k; for (k in MAP) if (MAP.hasOwnProperty(k)) n++; S.speaking = n > 0; S.pending = n > 1; }
    function langOf(u) { return u.lang || (u.voice && u.voice.lang) || 'fr-FR'; }
    function say(t) { try { if (typeof toast === 'function') toast(t); } catch (_) {} }
    function note() {
      try {
        var p = P(); if (!p || !p.info) return;
        Promise.resolve(p.info()).then(function (r) {
          var v = r && r.voice || ''; var m = /en ligne/.test(v) ? 'on' : /hors ligne/.test(v) ? 'off' : '';
          if (m && m !== noted) { noted = m; say(m === 'on' ? '🌐 Voix haute qualité (en ligne)' : '📴 Voix hors ligne'); }
        }, function () {});
      } catch (_) {}
    }

    function hook() {
      var p = P(); if (!p || !p.addListener || hook.done) return;
      hook.done = 1;
      p.addListener('ttsStart', function (e) {
        var u = e && MAP[e.id]; if (!u || u._s) return; u._s = 1; fire(u, 'start'); note();
      });
      p.addListener('ttsEnd', function (e) {
        var u = e && MAP[e.id]; if (!u) return; delete MAP[e.id]; upd(); fire(u, 'end');
      });
      p.addListener('ttsError', function (e) {
        var u = e && MAP[e.id]; if (!u) return; delete MAP[e.id]; upd(); fire(u, 'error', 'synthesis-failed');
      });
      p.addListener('ttsStopped', function () {
        MAP = {}; upd(); S.paused = false;
        try { if (typeof window.stopL === 'function') window.stopL(); } catch (_) {}
      });
    }

    var S = {
      speaking: false, pending: false, paused: false, onvoiceschanged: null,
      getVoices: function () { return VOICES.slice(); },
      speak: function (u) {
        if (!u) return; hook();
        var p = P();
        var id = 'u' + (++uid); MAP[id] = u; upd();
        if (!p) { delete MAP[id]; upd(); fire(u, 'error', 'synthesis-unavailable'); return; }
        var r = Math.max(0.3, Math.min(3, Number(u.rate) || 1)), pt = Math.max(0.3, Math.min(2, Number(u.pitch) || 1));
        Promise.resolve(p.speak({ id: id, text: u.text, lang: langOf(u), rate: r, pitch: pt, net: true })).catch(function () {
          if (MAP[id]) { delete MAP[id]; upd(); fire(u, 'error', 'synthesis-failed'); }
        });
      },
      cancel: function () {
        MAP = {}; S.paused = false; upd();
        try { var p = P(); if (p) p.stop(); } catch (_) {}
      },
      pause: function () {
        if (!S.speaking || S.paused) return;
        S.paused = true;
        try { var p = P(); if (p) p.pause(); } catch (_) {}
      },
      resume: function () {
        if (!S.paused) return;
        S.paused = false;
        try { var p = P(); if (p) p.resume(); } catch (_) {}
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

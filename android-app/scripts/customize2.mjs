// Lancé par customize.mjs (à la fin). Ajoute :
//  - lecture à voix haute native, en arrière-plan (service au premier plan + file d'attente native + voix en ligne quand la connexion existe) ;
//  - enregistrement audio natif (service au premier plan, indépendant de la page web : continue écran éteint ou application quittée).
import fs from 'node:fs';
import path from 'node:path';

const main = path.resolve('android/app/src/main');
const manifestPath = path.join(main, 'AndroidManifest.xml');
function find(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = find(p, name); if (r) return r; }
    else if (e.name === name) return p;
  }
  return null;
}
const mainPath = find(path.join(main, 'java'), 'MainActivity.java');
if (!mainPath) { console.log('customize2: MainActivity.java introuvable'); process.exit(0); }
const pkg = (fs.readFileSync(mainPath, 'utf8').match(/^\s*package\s+([\w.]+)\s*;/m) || [])[1];
const dir = path.dirname(mainPath);

fs.writeFileSync(path.join(dir, 'SpeechService.java'), `package ${pkg};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public class SpeechService extends Service {
  static final String CH = "lecture_voix";
  static final String ACT_STOP = "cahier.lecture.stop";
  private PowerManager.WakeLock wl;

  static void ensure(Context c) {
    try { ContextCompat.startForegroundService(c, new Intent(c, SpeechService.class)); } catch (Exception e) {}
  }

  static void release(Context c) {
    try { c.stopService(new Intent(c, SpeechService.class)); } catch (Exception e) {}
  }

  @Override
  public IBinder onBind(Intent i) { return null; }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    if (intent != null && ACT_STOP.equals(intent.getAction())) {
      TtsPlugin.hardStopFromService();
      stopForeground(true);
      stopSelf();
      return START_NOT_STICKY;
    }
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26 && nm != null) {
      nm.createNotificationChannel(new NotificationChannel(CH, "Lecture à voix haute", NotificationManager.IMPORTANCE_LOW));
    }
    Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
    PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Intent stop = new Intent(this, SpeechService.class);
    stop.setAction(ACT_STOP);
    PendingIntent ps = PendingIntent.getService(this, 1, stop, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    int icon = getResources().getIdentifier("ic_stat_notify", "drawable", getPackageName());
    if (icon == 0) icon = android.R.drawable.ic_media_play;
    Notification n = new NotificationCompat.Builder(this, CH)
      .setSmallIcon(icon)
      .setContentTitle("Cahier numérique")
      .setContentText("Lecture à voix haute en cours")
      .setContentIntent(pi)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .addAction(0, "Arrêter", ps)
      .build();
    if (Build.VERSION.SDK_INT >= 29) startForeground(1002, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
    else startForeground(1002, n);
    if (wl == null) {
      PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
      if (pm != null) {
        wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "cahier:lecture");
        wl.acquire(6 * 60 * 60 * 1000L);
      }
    }
    return START_NOT_STICKY;
  }

  @Override
  public void onDestroy() {
    try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) {}
    wl = null;
    stopForeground(true);
    super.onDestroy();
  }
}
`);

fs.writeFileSync(path.join(dir, 'TtsPlugin.java'), `package ${pkg};

import android.content.Context;
import android.media.AudioAttributes;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.Locale;
import java.util.Set;

@CapacitorPlugin(name = "Tts")
public class TtsPlugin extends Plugin {
  static TtsPlugin inst;

  static class Item {
    String uid;
    int part;
    int parts;
    String text;
    String lang;
    float rate;
    float pitch;
    boolean net;
    String key = "";
    boolean netVoice = false;
    boolean retried = false;
  }

  private TextToSpeech tts;
  private volatile boolean ready = false;
  private volatile boolean failed = false;
  private final ArrayList<Item> items = new ArrayList<Item>();
  private int enq = 0;
  private boolean paused = false;
  private long netBadUntil = 0;
  private int seq = 0;
  private String lastVoice = "";
  private final Handler main = new Handler(Looper.getMainLooper());
  private final Runnable releaser = new Runnable() {
    public void run() {
      boolean idle;
      synchronized (items) { idle = items.isEmpty() && !paused; }
      if (idle) SpeechService.release(getContext());
    }
  };

  static void hardStopFromService() {
    if (inst != null) inst.hardStop(true);
  }

  @Override
  public void load() {
    inst = this;
    init();
  }

  @Override
  protected void handleOnDestroy() {
    try { if (tts != null) tts.shutdown(); } catch (Exception e) {}
    inst = null;
  }

  private void emit(String ev, String id) {
    JSObject o = new JSObject();
    if (id != null) o.put("id", id);
    notifyListeners(ev, o);
  }

  private boolean isOnline() {
    try {
      ConnectivityManager cm = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
      Network n = cm.getActiveNetwork();
      if (n == null) return false;
      NetworkCapabilities c = cm.getNetworkCapabilities(n);
      return c != null && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    } catch (Exception e) {
      return false;
    }
  }

  private void init() {
    ready = false;
    failed = false;
    tts = new TextToSpeech(getContext(), new TextToSpeech.OnInitListener() {
      public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS) {
          try {
            tts.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
          } catch (Exception e) {}
          tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            public void onStart(String id) { onStarted(id); }
            public void onDone(String id) { onFinished(id); }
            public void onError(String id) { onFailed(id); }
            public void onError(String id, int code) { onFailed(id); }
          });
          ready = true;
          pump();
        } else {
          failed = true;
          ArrayList<String> uids = new ArrayList<String>();
          synchronized (items) {
            for (Item it : items) { if (!uids.contains(it.uid)) uids.add(it.uid); }
            items.clear();
            enq = 0;
          }
          for (String u : uids) emit("ttsError", u);
        }
      }
    });
  }

  private Voice pick(String lang, boolean wantNet) {
    try {
      Set<Voice> vs = tts.getVoices();
      if (vs == null) return null;
      Locale want = Locale.forLanguageTag(lang);
      Voice best = null;
      int bestScore = -1;
      for (Voice v : vs) {
        Locale l = v.getLocale();
        if (l == null || !l.getLanguage().equals(want.getLanguage())) continue;
        boolean net = v.isNetworkConnectionRequired();
        if (net && !wantNet) continue;
        Set<String> f = v.getFeatures();
        if (f != null && f.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
        int s = v.getQuality() * 10;
        if (l.getCountry().equals(want.getCountry())) s += 5;
        if (net) s += 4;
        if (s > bestScore) { bestScore = s; best = v; }
      }
      return best;
    } catch (Exception e) {
      return null;
    }
  }

  private boolean speakItem(Item it) {
    try {
      boolean online = it.net && isOnline() && System.currentTimeMillis() > netBadUntil;
      Voice v = pick(it.lang, online);
      int r = TextToSpeech.ERROR;
      it.netVoice = false;
      if (v != null) {
        r = tts.setVoice(v);
        if (r == TextToSpeech.SUCCESS) {
          it.netVoice = v.isNetworkConnectionRequired();
          lastVoice = v.getName() + (it.netVoice ? " (en ligne)" : " (hors ligne)");
        }
      }
      if (v == null || r != TextToSpeech.SUCCESS) {
        int l = tts.setLanguage(Locale.forLanguageTag(it.lang));
        if (l < 0 && it.lang.length() > 1) tts.setLanguage(new Locale(it.lang.substring(0, 2)));
        lastVoice = "défaut";
      }
      tts.setSpeechRate(it.rate);
      tts.setPitch(it.pitch);
      it.key = "k" + (++seq);
      int sr = tts.speak(it.text, TextToSpeech.QUEUE_ADD, null, it.key);
      return sr != TextToSpeech.ERROR;
    } catch (Exception e) {
      return false;
    }
  }

  private void pump() {
    ArrayList<String> bad = new ArrayList<String>();
    synchronized (items) {
      if (!ready || paused) return;
      while (enq < items.size() && enq < 2) {
        Item it = items.get(enq);
        if (speakItem(it)) {
          enq++;
        } else {
          String u = it.uid;
          bad.add(u);
          for (int i = items.size() - 1; i >= enq; i--) { if (items.get(i).uid.equals(u)) items.remove(i); }
        }
      }
    }
    for (String u : bad) emit("ttsError", u);
  }

  private void onStarted(String id) {
    String uid = null;
    synchronized (items) {
      for (Item it : items) {
        if (it.key.equals(id)) { if (it.part == 0) uid = it.uid; break; }
      }
    }
    if (uid != null) emit("ttsStart", uid);
  }

  private void onFinished(String id) {
    String endUid = null;
    boolean drained;
    synchronized (items) {
      if (items.isEmpty() || enq == 0 || !items.get(0).key.equals(id)) return;
      Item it = items.remove(0);
      enq--;
      if (it.part == it.parts - 1) endUid = it.uid;
      drained = items.isEmpty();
    }
    if (endUid != null) emit("ttsEnd", endUid);
    pump();
    if (drained) {
      main.removeCallbacks(releaser);
      main.postDelayed(releaser, 25000);
    }
  }

  private void onFailed(String id) {
    String failUid = null;
    synchronized (items) {
      if (items.isEmpty() || enq == 0 || !items.get(0).key.equals(id)) return;
      Item it = items.get(0);
      if (it.netVoice && !it.retried) {
        it.retried = true;
        netBadUntil = System.currentTimeMillis() + 120000L;
        enq = 0;
        try { tts.stop(); } catch (Exception e) {}
      } else {
        failUid = it.uid;
        try { tts.stop(); } catch (Exception e) {}
        enq = 0;
        for (int i = items.size() - 1; i >= 0; i--) { if (items.get(i).uid.equals(failUid)) items.remove(i); }
      }
    }
    if (failUid != null) emit("ttsError", failUid);
    pump();
  }

  static ArrayList<String> split(String t) {
    ArrayList<String> out = new ArrayList<String>();
    if (t == null) return out;
    StringBuilder cur = new StringBuilder();
    for (int i = 0; i < t.length(); i++) {
      char ch = t.charAt(i);
      if (ch == 13 || ch == 9) ch = ' ';
      cur.append(ch);
      boolean brk = ch == '.' || ch == '!' || ch == '?' || ch == ';' || ch == 10;
      if (cur.length() >= 450) {
        int sp = cur.lastIndexOf(" ");
        if (sp < 60) sp = cur.length() - 1;
        String a = cur.substring(0, sp + 1).trim();
        String rest = cur.substring(sp + 1);
        if (a.length() > 0) out.add(a);
        cur = new StringBuilder(rest);
      } else if (brk && cur.length() >= 120) {
        String a = cur.toString().trim();
        if (a.length() > 0) out.add(a);
        cur = new StringBuilder();
      }
    }
    String last = cur.toString().trim();
    if (last.length() > 0) out.add(last);
    return out;
  }

  @PluginMethod
  public void speak(PluginCall call) {
    String text = call.getString("text", "");
    String uid = call.getString("id", "u");
    String lang = call.getString("lang", "fr-FR");
    Double rate = call.getDouble("rate", 1.0);
    Double pitch = call.getDouble("pitch", 1.0);
    Boolean nb = call.getBoolean("net", true);
    boolean net = nb == null || nb.booleanValue();
    ArrayList<String> parts = split(text);
    if (parts.isEmpty()) {
      emit("ttsStart", uid);
      emit("ttsEnd", uid);
      call.resolve();
      return;
    }
    synchronized (items) {
      for (int i = 0; i < parts.size(); i++) {
        Item it = new Item();
        it.uid = uid;
        it.part = i;
        it.parts = parts.size();
        it.text = parts.get(i);
        it.lang = lang;
        it.rate = rate == null ? 1f : rate.floatValue();
        it.pitch = pitch == null ? 1f : pitch.floatValue();
        it.net = net;
        items.add(it);
      }
    }
    main.removeCallbacks(releaser);
    SpeechService.ensure(getContext());
    if (failed) init();
    pump();
    call.resolve();
  }

  private void hardStop(boolean notify) {
    synchronized (items) {
      items.clear();
      enq = 0;
      paused = false;
    }
    try { if (tts != null) tts.stop(); } catch (Exception e) {}
    main.removeCallbacks(releaser);
    main.postDelayed(releaser, 500);
    if (notify) emit("ttsStopped", null);
  }

  @PluginMethod
  public void stop(PluginCall call) {
    hardStop(false);
    call.resolve();
  }

  @PluginMethod
  public void pause(PluginCall call) {
    synchronized (items) {
      if (!items.isEmpty()) {
        paused = true;
        enq = 0;
        try { tts.stop(); } catch (Exception e) {}
      }
    }
    call.resolve();
  }

  @PluginMethod
  public void resume(PluginCall call) {
    synchronized (items) { paused = false; }
    pump();
    call.resolve();
  }

  @PluginMethod
  public void info(PluginCall call) {
    JSObject o = new JSObject();
    o.put("ready", ready);
    o.put("online", isOnline());
    o.put("voice", lastVoice);
    call.resolve(o);
  }
}
`);

fs.writeFileSync(path.join(dir, 'RecCore.java'), `package ${pkg};

import android.content.Context;
import android.content.SharedPreferences;
import android.media.MediaRecorder;
import android.os.Build;
import com.getcapacitor.JSObject;
import java.io.File;

public class RecCore {
  static final String PREFS = "cahier_rec";
  static MediaRecorder rec;
  static String curId = "";
  static String state = "idle";
  static long accum = 0;
  static long lastResume = 0;

  static String safe(String id) {
    StringBuilder b = new StringBuilder();
    if (id != null) {
      for (int i = 0; i < id.length(); i++) {
        char ch = id.charAt(i);
        if (Character.isLetterOrDigit(ch) || ch == '-' || ch == '_') b.append(ch);
      }
    }
    return b.length() == 0 ? "rec" : b.toString();
  }

  static File dir(Context c) {
    File d = new File(c.getFilesDir(), "rec");
    if (!d.exists()) d.mkdirs();
    return d;
  }

  static File file(Context c, String id) {
    return new File(dir(c), safe(id) + ".aac");
  }

  static long elapsed() {
    if ("recording".equals(state)) return accum + (System.currentTimeMillis() - lastResume);
    return accum;
  }

  static void save(Context c) {
    SharedPreferences.Editor e = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit();
    e.putString("id", curId);
    e.putString("state", state);
    e.putLong("ms", elapsed());
    e.apply();
  }

  static synchronized void start(Context c, String id) throws Exception {
    if (rec != null && ("recording".equals(state) || "paused".equals(state))) throw new Exception("deja_en_cours");
    String sid = safe(id);
    File f = file(c, sid);
    MediaRecorder r = Build.VERSION.SDK_INT >= 31 ? new MediaRecorder(c) : new MediaRecorder();
    try {
      r.setAudioSource(MediaRecorder.AudioSource.MIC);
      r.setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS);
      r.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
      r.setAudioEncodingBitRate(96000);
      r.setAudioSamplingRate(44100);
      r.setAudioChannels(1);
      r.setOutputFile(f.getAbsolutePath());
      r.prepare();
      r.start();
    } catch (Exception e) {
      try { r.release(); } catch (Exception z) {}
      throw e;
    }
    rec = r;
    curId = sid;
    state = "recording";
    accum = 0;
    lastResume = System.currentTimeMillis();
    save(c);
  }

  static synchronized void pause(Context c) {
    if (rec != null && "recording".equals(state)) {
      try {
        rec.pause();
        accum += System.currentTimeMillis() - lastResume;
        state = "paused";
        save(c);
      } catch (Exception e) {}
    }
  }

  static synchronized void resume(Context c) {
    if (rec != null && "paused".equals(state)) {
      try {
        rec.resume();
        lastResume = System.currentTimeMillis();
        state = "recording";
        save(c);
      } catch (Exception e) {}
    }
  }

  static synchronized void stop(Context c) {
    if (rec != null) {
      if ("recording".equals(state)) accum += System.currentTimeMillis() - lastResume;
      try { rec.stop(); } catch (Exception e) {}
      try { rec.release(); } catch (Exception e) {}
      rec = null;
      state = "stopped";
      save(c);
    }
  }

  static synchronized void clear(Context c, String id) {
    String sid = safe(id);
    try { file(c, sid).delete(); } catch (Exception e) {}
    if (sid.equals(curId) && rec == null) { state = "idle"; accum = 0; curId = ""; }
    SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    if (sid.equals(p.getString("id", ""))) p.edit().putString("state", "idle").putString("id", "").apply();
  }

  static synchronized JSObject status(Context c) {
    JSObject o = new JSObject();
    String st = state;
    String id = curId;
    long ms = elapsed();
    if ("idle".equals(st)) {
      SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
      String ps = p.getString("state", "idle");
      String pid = p.getString("id", "");
      if (!"idle".equals(ps) && pid.length() > 0) {
        File f = file(c, pid);
        if (f.exists() && f.length() > 0) {
          id = pid;
          if ("stopped".equals(ps)) { st = "stopped"; ms = p.getLong("ms", 0); }
          else { st = "orphan"; ms = f.length() * 8 / 96; }
        }
      }
    }
    o.put("state", st);
    o.put("id", id);
    o.put("ms", ms);
    long size = 0;
    if (id.length() > 0) {
      File f2 = file(c, id);
      if (f2.exists()) size = f2.length();
    }
    o.put("size", size);
    return o;
  }
}
`);

fs.writeFileSync(path.join(dir, 'RecorderService.java'), `package ${pkg};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public class RecorderService extends Service {
  static final String CH = "enregistrement_natif";
  static final String ACT_TOGGLE = "cahier.rec.toggle";
  static final String ACT_STOP = "cahier.rec.stop";
  private PowerManager.WakeLock wl;

  static void ensure(Context c) {
    try { ContextCompat.startForegroundService(c, new Intent(c, RecorderService.class)); } catch (Exception e) {}
  }

  static void release(Context c) {
    try { c.stopService(new Intent(c, RecorderService.class)); } catch (Exception e) {}
  }

  @Override
  public IBinder onBind(Intent i) { return null; }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    String a = intent == null ? null : intent.getAction();
    if (ACT_STOP.equals(a)) {
      RecCore.stop(this);
      stopForeground(true);
      stopSelf();
      return START_NOT_STICKY;
    }
    if (ACT_TOGGLE.equals(a)) {
      if ("recording".equals(RecCore.state)) RecCore.pause(this);
      else if ("paused".equals(RecCore.state)) RecCore.resume(this);
    }
    boolean paused = "paused".equals(RecCore.state);
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26 && nm != null) {
      nm.createNotificationChannel(new NotificationChannel(CH, "Enregistrement audio", NotificationManager.IMPORTANCE_LOW));
    }
    Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
    PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Intent tg = new Intent(this, RecorderService.class);
    tg.setAction(ACT_TOGGLE);
    PendingIntent ptg = PendingIntent.getService(this, 2, tg, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    Intent st = new Intent(this, RecorderService.class);
    st.setAction(ACT_STOP);
    PendingIntent pst = PendingIntent.getService(this, 3, st, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    int icon = getResources().getIdentifier("ic_stat_notify", "drawable", getPackageName());
    if (icon == 0) icon = android.R.drawable.ic_btn_speak_now;
    NotificationCompat.Builder b = new NotificationCompat.Builder(this, CH)
      .setSmallIcon(icon)
      .setContentTitle("Cahier numérique")
      .setContentText(paused ? "Enregistrement en pause" : "Enregistrement en cours")
      .setContentIntent(pi)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .addAction(0, paused ? "Reprendre" : "Pause", ptg)
      .addAction(0, "Terminer", pst);
    if (!paused) b.setUsesChronometer(true).setWhen(System.currentTimeMillis() - RecCore.elapsed());
    Notification n = b.build();
    if (Build.VERSION.SDK_INT >= 29) startForeground(1003, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
    else startForeground(1003, n);
    if (wl == null) {
      PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
      if (pm != null) {
        wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "cahier:enregistrement_natif");
        wl.acquire(10 * 60 * 60 * 1000L);
      }
    }
    return START_NOT_STICKY;
  }

  @Override
  public void onDestroy() {
    try { if (wl != null && wl.isHeld()) wl.release(); } catch (Exception e) {}
    wl = null;
    stopForeground(true);
    super.onDestroy();
  }
}
`);

fs.writeFileSync(path.join(dir, 'NativeRecPlugin.java'), `package ${pkg};

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.RandomAccessFile;
import java.util.Arrays;

@CapacitorPlugin(name = "NativeRec")
public class NativeRecPlugin extends Plugin {
  @PluginMethod
  public void start(PluginCall call) {
    try {
      Context c = getContext();
      if (ContextCompat.checkSelfPermission(c, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        call.reject("perm");
        return;
      }
      RecCore.start(c, call.getString("id", "rec"));
      RecorderService.ensure(c);
      call.resolve(RecCore.status(c));
    } catch (Exception e) {
      call.reject(String.valueOf(e.getMessage()));
    }
  }

  @PluginMethod
  public void pause(PluginCall call) {
    RecCore.pause(getContext());
    RecorderService.ensure(getContext());
    call.resolve(RecCore.status(getContext()));
  }

  @PluginMethod
  public void resume(PluginCall call) {
    RecCore.resume(getContext());
    RecorderService.ensure(getContext());
    call.resolve(RecCore.status(getContext()));
  }

  @PluginMethod
  public void stop(PluginCall call) {
    RecCore.stop(getContext());
    RecorderService.release(getContext());
    call.resolve(RecCore.status(getContext()));
  }

  @PluginMethod
  public void status(PluginCall call) {
    call.resolve(RecCore.status(getContext()));
  }

  @PluginMethod
  public void read(PluginCall call) {
    try {
      File f = RecCore.file(getContext(), call.getString("id", ""));
      Double offD = call.getDouble("offset", 0.0);
      long off = offD == null ? 0L : offD.longValue();
      Integer lenI = call.getInt("length", 1048576);
      int len = lenI == null ? 1048576 : lenI.intValue();
      if (len < 1) len = 1;
      if (len > 4194304) len = 4194304;
      RandomAccessFile raf = new RandomAccessFile(f, "r");
      byte[] buf = new byte[len];
      int n;
      try {
        raf.seek(off);
        n = raf.read(buf);
      } finally {
        raf.close();
      }
      if (n < 0) n = 0;
      byte[] out = n == len ? buf : Arrays.copyOf(buf, n);
      JSObject o = new JSObject();
      o.put("data", Base64.encodeToString(out, Base64.NO_WRAP));
      o.put("n", n);
      o.put("size", f.length());
      call.resolve(o);
    } catch (Exception e) {
      call.reject(String.valueOf(e.getMessage()));
    }
  }

  @PluginMethod
  public void clear(PluginCall call) {
    RecCore.clear(getContext(), call.getString("id", ""));
    call.resolve();
  }
}
`);

let m = fs.readFileSync(manifestPath, 'utf8');
for (const p of ['FOREGROUND_SERVICE_MEDIA_PLAYBACK', 'ACCESS_NETWORK_STATE', 'RECORD_AUDIO']) {
  if (!m.includes('android.permission.' + p)) m = m.replace('</manifest>', `    <uses-permission android:name="android.permission.${p}" />\n</manifest>`);
}
if (!m.includes('.SpeechService')) {
  m = m.replace('</application>', `        <service android:name=".SpeechService" android:exported="false" android:foregroundServiceType="mediaPlayback" />\n    </application>`);
}
if (!m.includes('.RecorderService')) {
  m = m.replace('</application>', `        <service android:name=".RecorderService" android:exported="false" android:foregroundServiceType="microphone" />\n    </application>`);
}
fs.writeFileSync(manifestPath, m);
console.log('customize2: OK (' + pkg + ')');

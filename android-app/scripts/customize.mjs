// Lancé automatiquement par « cap sync » (hook capacitor:sync:after de package.json), après la création du projet Android.
// 1) MainActivity : l'application reste entre la barre d'état et la barre de navigation (comme une appli normale).
// 2) Service au premier plan « micro » : l'enregistrement audio continue écran éteint.
// 3) Alarmes natives (AlarmManager) avec son au choix.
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
if (!mainPath) { console.log('customize: MainActivity.java introuvable, rien à faire'); process.exit(0); }
const pkg = (fs.readFileSync(mainPath, 'utf8').match(/^\s*package\s+([\w.]+)\s*;/m) || [])[1];
if (!pkg) { console.log('customize: package introuvable'); process.exit(1); }
const dir = path.dirname(mainPath);

fs.writeFileSync(mainPath, `package ${pkg};

import android.graphics.Color;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(RecordingPlugin.class);
    registerPlugin(AlarmsPlugin.class);
    registerPlugin(PrintPlugin.class);
    registerPlugin(TtsPlugin.class);
    registerPlugin(ThemePlugin.class);
    registerPlugin(NativeRecPlugin.class);
    super.onCreate(savedInstanceState);
    getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    getWindow().getDecorView().setBackgroundColor(Color.parseColor("#0B1020"));
    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightStatusBars(false);
    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightNavigationBars(false);
    View content = findViewById(android.R.id.content);
    ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
      Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
      int bottom = bars.bottom;
      if (ime.bottom > 0) {
        int[] loc = new int[2];
        v.getLocationOnScreen(loc);
        android.util.DisplayMetrics dm = new android.util.DisplayMetrics();
        getWindowManager().getDefaultDisplay().getRealMetrics(dm);
        int overlap = (loc[1] + v.getHeight()) - (dm.heightPixels - ime.bottom);
        bottom = overlap > 0 ? overlap : 0;
      }
      v.setPadding(bars.left, bars.top, bars.right, bottom);
      return WindowInsetsCompat.CONSUMED;
    });
    content.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
      if ((bottom - top) != (oldBottom - oldTop)) ViewCompat.requestApplyInsets(view);
    });
    ViewCompat.requestApplyInsets(content);
  }

  private void keepAlive() {
    try {
      WebView w = getBridge().getWebView();
      w.onResume();
      w.resumeTimers();
    } catch (Exception e) {}
  }

  @Override
  public void onPause() { super.onPause(); keepAlive(); }

  @Override
  public void onStop() { super.onStop(); keepAlive(); }
}
`);

fs.writeFileSync(path.join(dir, 'RecordingPlugin.java'), `package ${pkg};

import android.content.Intent;
import androidx.core.content.ContextCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Recording")
public class RecordingPlugin extends Plugin {
  @PluginMethod
  public void start(PluginCall call) {
    try {
      Intent i = new Intent(getContext(), RecordingService.class);
      i.putExtra("title", call.getString("title", "Enregistrement en cours"));
      ContextCompat.startForegroundService(getContext(), i);
      call.resolve();
    } catch (Exception e) {
      call.reject(String.valueOf(e.getMessage()));
    }
  }

  @PluginMethod
  public void stop(PluginCall call) {
    try {
      getContext().stopService(new Intent(getContext(), RecordingService.class));
      call.resolve();
    } catch (Exception e) {
      call.reject(String.valueOf(e.getMessage()));
    }
  }
}
`);

fs.writeFileSync(path.join(dir, 'PrintPlugin.java'), `package ${pkg};

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Print")
public class PrintPlugin extends Plugin {
  @PluginMethod
  public void html(final PluginCall call) {
    final String html = call.getString("html", "");
    final String title = call.getString("title", "Cahier numerique");
    getActivity().runOnUiThread(new Runnable() {
      public void run() {
        try {
          final WebView w = new WebView(getActivity());
          final boolean[] done = new boolean[] { false };
          w.setWebViewClient(new WebViewClient() {
            public void onPageFinished(WebView v, String url) {
              if (done[0]) return;
              done[0] = true;
              PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
              pm.print(title, v.createPrintDocumentAdapter(title), new PrintAttributes.Builder().build());
              call.resolve();
            }
          });
          w.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
        } catch (Exception e) {
          call.reject("print_failed");
        }
      }
    });
  }
}
`);

fs.writeFileSync(path.join(dir, 'ThemePlugin.java'), `package ${pkg};

import android.graphics.Color;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Theme")
public class ThemePlugin extends Plugin {
  @PluginMethod
  public void set(final PluginCall call) {
    final String bg = call.getString("bg", "#0B1020");
    final boolean light = Boolean.TRUE.equals(call.getBoolean("light", false));
    getActivity().runOnUiThread(new Runnable() {
      public void run() {
        try {
          Window w = getActivity().getWindow();
          w.getDecorView().setBackgroundColor(Color.parseColor(bg));
          WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
          c.setAppearanceLightStatusBars(light);
          c.setAppearanceLightNavigationBars(light);
          call.resolve();
        } catch (Exception e) {
          call.reject("theme_failed");
        }
      }
    });
  }
}
`);

fs.writeFileSync(path.join(dir, 'TtsPlugin.java'), `package ${pkg};

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

@CapacitorPlugin(name = "Tts")
public class TtsPlugin extends Plugin {
  private TextToSpeech tts;
  private volatile boolean ready = false;
  private volatile boolean failed = false;
  private Runnable pending = null;
  private PluginCall pendingCall = null;

  @Override
  public void load() { init(); }

  private void emit(String ev, String id) {
    JSObject o = new JSObject();
    o.put("id", id);
    notifyListeners(ev, o);
  }

  private void init() {
    tts = new TextToSpeech(getContext(), new TextToSpeech.OnInitListener() {
      public void onInit(int status) {
        if (status == TextToSpeech.SUCCESS) {
          ready = true;
          failed = false;
          tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            public void onStart(String id) { emit("ttsStart", id); }
            public void onDone(String id) { emit("ttsEnd", id); }
            public void onError(String id) { emit("ttsError", id); }
            public void onError(String id, int code) { emit("ttsError", id); }
          });
          Runnable r = pending;
          pending = null;
          pendingCall = null;
          if (r != null) r.run();
        } else {
          failed = true;
          if (pendingCall != null) { pendingCall.reject("no_tts"); pendingCall = null; pending = null; }
        }
      }
    });
  }

  @PluginMethod
  public void speak(final PluginCall call) {
    final String text = call.getString("text", "");
    final String lang = call.getString("lang", "fr-FR");
    final Double rate = call.getDouble("rate", 1.0);
    final Double pitch = call.getDouble("pitch", 1.0);
    final String id = call.getString("id", "u");
    Runnable r = new Runnable() {
      public void run() {
        try {
          Locale l = Locale.forLanguageTag(lang);
          int res = tts.setLanguage(l);
          if (res < 0 && lang.length() > 2) res = tts.setLanguage(new Locale(lang.substring(0, 2)));
          tts.setSpeechRate(rate.floatValue());
          tts.setPitch(pitch.floatValue());
          int max = TextToSpeech.getMaxSpeechInputLength();
          String t = text.length() > max - 1 ? text.substring(0, max - 1) : text;
          int sr = tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, id);
          if (sr == TextToSpeech.ERROR) { call.reject("speak_failed"); return; }
          JSObject o = new JSObject();
          o.put("langOk", res >= 0);
          call.resolve(o);
        } catch (Exception e) {
          call.reject(String.valueOf(e.getMessage()));
        }
      }
    };
    if (ready) { r.run(); return; }
    pending = r;
    pendingCall = call;
    if (failed) { failed = false; init(); }
  }

  @PluginMethod
  public void stop(PluginCall call) {
    try { if (tts != null) tts.stop(); } catch (Exception e) {}
    call.resolve();
  }

  @Override
  protected void handleOnDestroy() {
    try { if (tts != null) tts.shutdown(); } catch (Exception e) {}
  }
}
`);

fs.writeFileSync(path.join(dir, 'RecordingService.java'), `package ${pkg};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import androidx.core.app.NotificationCompat;

public class RecordingService extends Service {
  private PowerManager.WakeLock wl;

  @Override
  public IBinder onBind(Intent intent) { return null; }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    String ch = "enregistrement";
    NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
    if (Build.VERSION.SDK_INT >= 26 && nm != null) {
      nm.createNotificationChannel(new NotificationChannel(ch, "Enregistrement audio", NotificationManager.IMPORTANCE_LOW));
    }
    Intent open = getPackageManager().getLaunchIntentForPackage(getPackageName());
    PendingIntent pi = PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    int icon = getResources().getIdentifier("ic_stat_notify", "drawable", getPackageName());
    if (icon == 0) icon = android.R.drawable.ic_btn_speak_now;
    String text = (intent != null && intent.getStringExtra("title") != null) ? intent.getStringExtra("title") : "Enregistrement en cours";
    Notification n = new NotificationCompat.Builder(this, ch)
      .setSmallIcon(icon)
      .setContentTitle("Cahier numérique")
      .setContentText(text)
      .setContentIntent(pi)
      .setOngoing(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .build();
    if (Build.VERSION.SDK_INT >= 29) startForeground(1001, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
    else startForeground(1001, n);
    if (wl == null) {
      PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
      if (pm != null) {
        wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "cahier:enregistrement");
        wl.acquire(6 * 60 * 60 * 1000L);
      }
    }
    return START_NOT_STICKY;
  }

  @Override
  public void onDestroy() {
    if (wl != null && wl.isHeld()) wl.release();
    wl = null;
    stopForeground(true);
    super.onDestroy();
  }
}
`);

fs.writeFileSync(path.join(dir, 'AlarmHelper.java'), `package ${pkg};

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

public class AlarmHelper {
  static final String PREFS = "cahier_alarms";

  static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

  static PendingIntent pi(Context c, int id, String t, String b) {
    Intent i = new Intent(c, AlarmReceiver.class);
    i.setAction("cahier.alarm." + id);
    i.putExtra("id", id); i.putExtra("t", t); i.putExtra("b", b);
    return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
  }

  static void cancelAll(Context c) {
    try {
      AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
      JSONArray old = new JSONArray(prefs(c).getString("items", "[]"));
      for (int k = 0; k < old.length(); k++) {
        JSONObject o = old.getJSONObject(k);
        am.cancel(pi(c, o.getInt("id"), "", ""));
      }
    } catch (Exception e) {}
  }

  static void scheduleAll(Context c, JSONArray items) {
    try {
      AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
      long now = System.currentTimeMillis();
      boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
      for (int k = 0; k < items.length(); k++) {
        JSONObject o = items.getJSONObject(k);
        long at = o.getLong("at");
        if (at <= now) continue;
        PendingIntent p = pi(c, o.getInt("id"), o.optString("t"), o.optString("b"));
        if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
        else {
          Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
          PendingIntent show = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
          am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), p);
        }
      }
    } catch (Exception e) {}
  }

  static String soundKey(Context c) { return prefs(c).getString("sound", ""); }

  static String channelId(Context c) {
    String s = soundKey(c);
    return "rappels_" + (s.isEmpty() ? "def" : Integer.toHexString(s.hashCode()));
  }

  static void ensureChannel(Context c) {
    if (Build.VERSION.SDK_INT < 26) return;
    NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
    String id = channelId(c);
    if (nm.getNotificationChannel(id) != null) return;
    String s = soundKey(c);
    NotificationChannel ch = new NotificationChannel(id, "Rappels du Carnet", NotificationManager.IMPORTANCE_HIGH);
    ch.enableVibration(true);
    ch.enableLights(true);
    if (s.equals("silent")) ch.setSound(null, null);
    else if (!s.isEmpty()) ch.setSound(Uri.parse(s), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
    nm.createNotificationChannel(ch);
    for (NotificationChannel o : nm.getNotificationChannels()) {
      if (o.getId().startsWith("rappels_") && !o.getId().equals(id)) nm.deleteNotificationChannel(o.getId());
    }
  }
}
`);

fs.writeFileSync(path.join(dir, 'AlarmReceiver.java'), `package ${pkg};

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;

public class AlarmReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context c, Intent in) {
    try {
      AlarmHelper.ensureChannel(c);
      NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
      Intent open = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
      PendingIntent p = PendingIntent.getActivity(c, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
      int icon = c.getResources().getIdentifier("ic_stat_notify", "drawable", c.getPackageName());
      if (icon == 0) icon = android.R.drawable.ic_popup_reminder;
      String t = in.getStringExtra("t"), b = in.getStringExtra("b");
      NotificationCompat.Builder nb = new NotificationCompat.Builder(c, AlarmHelper.channelId(c))
        .setSmallIcon(icon).setContentTitle(t == null || t.isEmpty() ? "Cahier numérique" : t)
        .setContentText(b == null ? "" : b).setStyle(new NotificationCompat.BigTextStyle().bigText(b == null ? "" : b))
        .setContentIntent(p).setAutoCancel(true).setPriority(NotificationCompat.PRIORITY_HIGH)
        .setCategory(NotificationCompat.CATEGORY_REMINDER).setColor(0xFF6366F1);
      if (Build.VERSION.SDK_INT < 26) {
        String s = AlarmHelper.soundKey(c);
        if (s.equals("silent")) nb.setSound(null);
        else if (!s.isEmpty()) nb.setSound(Uri.parse(s));
        else nb.setDefaults(Notification.DEFAULT_ALL);
      }
      nm.notify(in.getIntExtra("id", 1), nb.build());
    } catch (Exception e) {}
  }
}
`);

fs.writeFileSync(path.join(dir, 'BootReceiver.java'), `package ${pkg};

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import org.json.JSONArray;

public class BootReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context c, Intent in) {
    try { AlarmHelper.scheduleAll(c, new JSONArray(AlarmHelper.prefs(c).getString("items", "[]"))); } catch (Exception e) {}
  }
}
`);

fs.writeFileSync(path.join(dir, 'AlarmsPlugin.java'), `package ${pkg};

import android.app.Activity;
import android.content.Intent;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;
import org.json.JSONObject;

@CapacitorPlugin(name = "Alarms")
public class AlarmsPlugin extends Plugin {
  @PluginMethod
  public void schedule(PluginCall call) {
    try {
      JSArray arr = call.getArray("items");
      JSONArray items = new JSONArray();
      for (int k = 0; k < arr.length() && k < 60; k++) {
        JSONObject o = arr.getJSONObject(k);
        JSONObject r = new JSONObject();
        r.put("id", o.getInt("id")); r.put("at", o.getLong("at"));
        r.put("t", o.optString("t")); r.put("b", o.optString("b"));
        items.put(r);
      }
      AlarmHelper.cancelAll(getContext());
      AlarmHelper.ensureChannel(getContext());
      AlarmHelper.prefs(getContext()).edit().putString("items", items.toString()).apply();
      AlarmHelper.scheduleAll(getContext(), items);
      JSObject res = new JSObject(); res.put("count", items.length());
      call.resolve(res);
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
  }

  @PluginMethod
  public void status(PluginCall call) {
    JSObject r = new JSObject();
    try {
      android.app.AlarmManager am = (android.app.AlarmManager) getContext().getSystemService(android.content.Context.ALARM_SERVICE);
      r.put("exact", Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms());
      PowerManager pm = (PowerManager) getContext().getSystemService(android.content.Context.POWER_SERVICE);
      r.put("battery", pm.isIgnoringBatteryOptimizations(getContext().getPackageName()));
      r.put("count", new JSONArray(AlarmHelper.prefs(getContext()).getString("items", "[]")).length());
      r.put("sound", soundTitle());
    } catch (Exception e) { r.put("error", String.valueOf(e.getMessage())); }
    call.resolve(r);
  }

  private String soundTitle() {
    String s = AlarmHelper.soundKey(getContext());
    if (s.isEmpty()) return "Son par défaut";
    if (s.equals("silent")) return "Silencieux";
    try { return RingtoneManager.getRingtone(getContext(), Uri.parse(s)).getTitle(getContext()); } catch (Exception e) { return "Son choisi"; }
  }

  @PluginMethod
  public void pickSound(PluginCall call) {
    Intent i = new Intent(RingtoneManager.ACTION_RINGTONE_PICKER);
    i.putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_NOTIFICATION | RingtoneManager.TYPE_ALARM | RingtoneManager.TYPE_RINGTONE);
    i.putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Son des rappels");
    i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true);
    i.putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, true);
    String s = AlarmHelper.soundKey(getContext());
    if (!s.isEmpty() && !s.equals("silent")) i.putExtra(RingtoneManager.EXTRA_RINGTONE_EXISTING_URI, Uri.parse(s));
    startActivityForResult(call, i, "soundResult");
  }

  @ActivityCallback
  private void soundResult(PluginCall call, ActivityResult result) {
    if (call == null) return;
    JSObject r = new JSObject();
    if (result.getResultCode() == Activity.RESULT_OK && result.getData() != null) {
      Uri u = result.getData().getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI);
      String v = u == null ? "silent" : u.toString();
      if (u != null && u.equals(Settings.System.DEFAULT_NOTIFICATION_URI)) v = "";
      AlarmHelper.prefs(getContext()).edit().putString("sound", v).apply();
      AlarmHelper.ensureChannel(getContext());
      r.put("changed", true);
    } else r.put("changed", false);
    r.put("sound", soundTitle());
    call.resolve(r);
  }

  @PluginMethod
  public void batteryExempt(PluginCall call) {
    try {
      Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
      i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(i);
      call.resolve();
    } catch (Exception e) {
      try {
        Intent i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS); i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i); call.resolve();
      } catch (Exception e2) { call.reject(String.valueOf(e2.getMessage())); }
    }
  }

  @PluginMethod
  public void exactSettings(PluginCall call) {
    try {
      Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()));
      i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      getContext().startActivity(i); call.resolve();
    } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
  }
}
`);

let m = fs.readFileSync(manifestPath, 'utf8');
for (const p of ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MICROPHONE', 'SCHEDULE_EXACT_ALARM', 'USE_EXACT_ALARM', 'REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', 'RECEIVE_BOOT_COMPLETED', 'POST_NOTIFICATIONS', 'WAKE_LOCK']) {
  if (!m.includes('android.permission.' + p)) m = m.replace('</manifest>', `    <uses-permission android:name="android.permission.${p}" />\n</manifest>`);
}
if (!m.includes('android.intent.action.TTS_SERVICE')) {
  m = m.replace('</manifest>', `    <queries>\n        <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>\n    </queries>\n</manifest>`);
}
if (!m.includes('.RecordingService')) {
  m = m.replace('</application>', `        <service android:name=".RecordingService" android:exported="false" android:foregroundServiceType="microphone" />\n    </application>`);
}
if (!m.includes('.AlarmReceiver')) {
  m = m.replace('</application>', `        <receiver android:name=".AlarmReceiver" android:exported="false" />\n        <receiver android:name=".BootReceiver" android:exported="true"><intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /></intent-filter></receiver>\n    </application>`);
}
fs.writeFileSync(manifestPath, m);
// Version des fichiers web embarqués (sert à la mise à jour automatique).
const maj = path.join(main, 'assets/public/cn-update.js');
if (fs.existsSync(maj)) {
  const { execSync } = await import('node:child_process');
  const v = execSync('git log -1 --format=%ct').toString().trim();
  fs.writeFileSync(maj, fs.readFileSync(maj, 'utf8').replace('__CN_WEB__', v));
  console.log('customize: version web ' + v);
}
await import('./customize2.mjs');
console.log('customize: OK (' + pkg + ')');

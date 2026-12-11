// Lancé automatiquement par « cap sync » (hook capacitor:sync:after de package.json), après la création du projet Android.
// 1) MainActivity : l'application reste entre la barre d'état et la barre de navigation (comme une appli normale).
// 2) Service au premier plan « micro » : l'enregistrement audio continue écran éteint.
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
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(RecordingPlugin.class);
    super.onCreate(savedInstanceState);
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    getWindow().getDecorView().setBackgroundColor(Color.parseColor("#0B1020"));
    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightStatusBars(false);
    WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightNavigationBars(false);
    View content = findViewById(android.R.id.content);
    ViewCompat.setOnApplyWindowInsetsListener(content, (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
      Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
      v.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom));
      return WindowInsetsCompat.CONSUMED;
    });
    ViewCompat.requestApplyInsets(content);
  }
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

let m = fs.readFileSync(manifestPath, 'utf8');
for (const p of ['FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_MICROPHONE']) {
  if (!m.includes('android.permission.' + p)) m = m.replace('</manifest>', `    <uses-permission android:name="android.permission.${p}" />\n</manifest>`);
}
if (!m.includes('.RecordingService')) {
  m = m.replace('</application>', `        <service android:name=".RecordingService" android:exported="false" android:foregroundServiceType="microphone" />\n    </application>`);
}
fs.writeFileSync(manifestPath, m);
console.log('customize: OK (' + pkg + ')');

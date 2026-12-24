package jp.starship.jibundevvital;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.os.PowerManager;

/** While the band is connected: tells the phone's owner so, and keeps the phone from putting the app to sleep. */
public class Stay extends Service {
  private PowerManager.WakeLock awake;
  private final BroadcastReceiver light = new BroadcastReceiver() { // Front tells its own coming and going; this is for when it is not there
    @Override public void onReceive(Context c, Intent i) { Vital app = (Vital) getApplication(); app.band.tell("place", Intent.ACTION_SCREEN_OFF.equals(i.getAction()) ? "dark" : app.shown ? "front" : "back"); }
  };

  @Override public void onCreate() {
    super.onCreate();
    NotificationChannel quiet = new NotificationChannel("stay", "バンドとつながっている間", NotificationManager.IMPORTANCE_LOW);
    quiet.setShowBadge(false); // a mark on the icon would look as if something had arrived
    getSystemService(NotificationManager.class).createNotificationChannel(quiet);
    Notification n = new Notification.Builder(this, "stay").setSmallIcon(android.R.drawable.stat_sys_data_bluetooth).setContentTitle("バンドとつながっています")
        .setContentText("タップすると、画面に戻ります").setOngoing(true)
        .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, Front.class), PendingIntent.FLAG_IMMUTABLE)).build();
    // Behind another app, Android may refuse this. Letting that through would end the whole app, and Android would start it again only to fail again.
    try { startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE); } catch (RuntimeException e) { android.util.Log.w("vital", "cannot stay", e); stopSelf(); return; }
    awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "vital:band"); awake.acquire();
    IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF); f.addAction(Intent.ACTION_SCREEN_ON); registerReceiver(light, f, Context.RECEIVER_NOT_EXPORTED);
  }
  @Override public int onStartCommand(Intent i, int flags, int id) { return START_NOT_STICKY; }
  @Override public void onDestroy() { if (awake != null) { awake.release(); unregisterReceiver(light); } super.onDestroy(); }
  @Override public IBinder onBind(Intent i) { return null; }
}

package jp.starship.jibundevvital;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.os.PowerManager;
import android.view.WindowInsets;
import android.webkit.WebView;
import android.widget.FrameLayout;

/** The screen. It only borrows the page: closing it does not stop what the page is doing. */
public class Front extends Activity {
  static final String[] NEED = { Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.POST_NOTIFICATIONS };
  private Vital app;
  private FrameLayout frame;
  private Runnable yes, no;

  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    app = (Vital) getApplication(); app.front = this;
    WebView page = app.page(); app.around.setBaseContext(this);
    app.takeOut();
    frame = new FrameLayout(this); frame.setBackgroundColor(0xff0f1613); frame.addView(page); setContentView(frame);
    frame.setOnApplyWindowInsetsListener((v, i) -> {
      Insets e = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      v.setPadding(e.left, e.top, e.right, e.bottom); return WindowInsets.CONSUMED;
    });
    getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, () -> moveTaskToBack(true));
    if (b == null) opened(getIntent());
  }
  @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); opened(i); }
  /** Opened by a link: the clinic's invitation, or what Chrome hands over. The page asks the owner before it uses either. */
  private void opened(Intent i) {
    Uri u = i.getData(); if (u == null || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
    if ("https".equals(u.getScheme()) && Vital.HOST.equals(u.getHost()) && "/band.html".equals(u.getPath()) && "band.html".equals(app.start())) app.page.loadUrl(u.toString());
    else if ("vital".equals(u.getScheme()) && u.getLastPathSegment() != null) app.band.handover(u.getLastPathSegment());
  }
  @Override protected void onStart() { super.onStart(); app.shown = true; app.band.tell("place", "front"); app.band.stay(); } // refused while we were behind? now it may start
  @Override protected void onStop() { super.onStop(); app.shown = false; app.band.tell("place", getSystemService(PowerManager.class).isInteractive() ? "back" : "dark"); }
  @Override protected void onDestroy() {
    if (app.front == this) { app.front = null; app.hide(); }
    super.onDestroy();
  }

  /** Bluetooth is a must; the notice is not. */
  void allowed(Runnable yes, Runnable no) {
    if (granted()) { yes.run(); return; }
    this.yes = yes; this.no = no; requestPermissions(NEED, 1);
  }
  private boolean granted() {
    return checkSelfPermission(NEED[0]) == PackageManager.PERMISSION_GRANTED && checkSelfPermission(NEED[1]) == PackageManager.PERMISSION_GRANTED;
  }
  @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
    Runnable next = granted() ? yes : no; yes = no = null; if (next != null) next.run();
  }
}

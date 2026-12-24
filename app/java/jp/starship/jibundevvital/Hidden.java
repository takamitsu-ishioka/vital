package jp.starship.jibundevvital;

import android.app.Presentation;
import android.graphics.PixelFormat;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.WindowManager;

/**
 * A window that nobody sees, on a display that is not there. When the owner sweeps the app away while the band is connected,
 * the page would lose its window, and Android then stops its timers and its talk with the server (seen on Android 16, 2026-12-24).
 */
class Hidden {
  private final ImageReader paper;
  private final VirtualDisplay display;
  private final Presentation window;

  Hidden(Vital app, View page) {
    paper = ImageReader.newInstance(360, 640, PixelFormat.RGBA_8888, 2);
    paper.setOnImageAvailableListener((r) -> { Image i = r.acquireLatestImage(); if (i != null) i.close(); }, new Handler(Looper.getMainLooper()));
    display = app.getSystemService(DisplayManager.class).createVirtualDisplay("vital", 360, 640, 160, paper.getSurface(), 0);
    window = new Presentation(app, display.getDisplay());
    try { window.setContentView(page); window.show(); }
    catch (WindowManager.InvalidDisplayException | WindowManager.BadTokenException e) { close(); throw e; }
  }
  /** The page must have been taken out before. */
  void close() { window.dismiss(); display.release(); paper.close(); }
}

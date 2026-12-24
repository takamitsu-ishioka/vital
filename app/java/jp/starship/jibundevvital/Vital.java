package jp.starship.jibundevvital;

import android.annotation.SuppressLint;
import android.app.Application;
import android.content.Context;
import android.content.MutableContextWrapper;
import android.net.Uri;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

/** Holds the page for as long as the app lives, so that it goes on when the screen shows something else. */
public class Vital extends Application {
  static final String HOST = "vital.jibundev.starship.jp";
  MutableContextWrapper around;
  WebView page;
  Band band;
  Front front; // the screen, while there is one
  boolean shown; // and the owner sees it

  /** A page that is never told it is hidden: a hidden page has its timers slowed down. */
  static class Page extends WebView {
    Page(Context c) { super(c); }
    @Override protected void onWindowVisibilityChanged(int v) { super.onWindowVisibilityChanged(View.VISIBLE); }
  }

  @SuppressLint("SetJavaScriptEnabled")
  WebView page() {
    if (page != null) return page;
    around = new MutableContextWrapper(this);
    page = new Page(around);
    page.getSettings().setJavaScriptEnabled(true);
    page.getSettings().setDomStorageEnabled(true);
    page.getSettings().setAllowFileAccess(false);
    page.getSettings().setAllowContentAccess(false);
    page.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
    page.setBackgroundColor(0xff0f1613);
    page.setWebChromeClient(new WebChromeClient());
    page.setWebViewClient(new WebViewClient() {
      // The pages come from inside the app; only the boxes come from the server. Nothing else is reachable.
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl(); String path = u.getPath() == null ? "" : u.getPath();
        if ("blob".equals(u.getScheme()) || "data".equals(u.getScheme())) return null;
        if (!"https".equals(u.getScheme()) || !HOST.equals(u.getHost())) return none();
        if (path.startsWith("/box/")) return null;
        try {
          InputStream in = getAssets().open("web" + path);
          return new WebResourceResponse(path.endsWith(".js") ? "text/javascript" : "text/html", "utf-8", in);
        } catch (IOException e) { return none(); }
      }
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !HOST.equals(r.getUrl().getHost()); }
    });
    band = new Band(this);
    page.addJavascriptInterface(band, "AndroidBand");
    page.loadUrl("https://" + HOST + "/" + start());
    return page;
  }

  private Hidden hidden;
  /** Takes the page out of whatever window it is in. */
  void takeOut() {
    if (page.getParent() != null) ((ViewGroup) page.getParent()).removeView(page);
    if (hidden != null) { hidden.close(); hidden = null; }
  }
  /** The screen is gone. While the band is connected, the page goes on in a window that nobody sees. */
  void hide() {
    around.setBaseContext(this); takeOut();
    if (band.busy()) try { hidden = new Hidden(this, page); } catch (RuntimeException e) { takeOut(); Log.w("vital", "no hidden window", e); }
  }
  /** The band is gone, too: nothing to go on for. */
  void rest() { if (hidden != null) takeOut(); }

  static WebResourceResponse none() {
    return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(), new ByteArrayInputStream(new byte[0]));
  }

  String start() {
    try (InputStream in = getAssets().open("start")) { return new String(in.readAllBytes(), StandardCharsets.UTF_8).trim(); }
    catch (IOException e) { throw new IllegalStateException(e); }
  }
}

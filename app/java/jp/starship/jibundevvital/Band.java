package jp.starship.jibundevvital;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.ContentValues;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.widget.ArrayAdapter;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * The phone's Bluetooth, handed to the page. It knows nothing about bands: what to say to them is in the page's scripts.
 * The page asks by call(id, what, a, b, c); bluetooth.js gets done(id, error, value) once for each, and event(kind, value).
 */
@SuppressLint("MissingPermission")
public class Band {
  private static final UUID NOTIFY_ON = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
  private final Vital app;
  private final Handler main = new Handler(Looper.getMainLooper());
  private final SharedPreferences kept;
  private final Map<String, BluetoothDevice> met = new HashMap<>();
  private BluetoothGatt gatt;
  private boolean linked;
  private int connecting, waiting; // the call to answer when the connection, or the one thing asked of it, is done (0: none)

  Band(Vital app) { this.app = app; kept = app.getSharedPreferences("bands", 0); }

  void tell(String kind, String value) { script("event", JSONObject.quote(kind), JSONObject.quote(value)); }
  private void done(int id, String error, String json) { if (id != 0) script("done", "" + id, error == null ? "null" : JSONObject.quote(error), json == null ? "null" : json); }
  private void script(String f, String... args) { main.post(() -> app.page.evaluateJavascript("window.__band&&__band." + f + "(" + String.join(",", args) + ")", null)); }

  private String handed; // from Chrome, until the page takes it
  void handover(String text) { handed = text; tell("handover", ""); }

  @JavascriptInterface public void call(int id, String what, String a, String b, String c) {
    main.post(() -> {
      try {
        switch (what) {
          case "choose": permitted(id, () -> choose(id, new JSONArray(a), new JSONArray(b))); break;
          case "known": done(id, null, known().toString()); break;
          case "connect": permitted(id, () -> connect(id, a)); break;
          case "disconnect": over("切った"); done(id, null, null); break;
          case "notify": one(id, () -> listen(find(a, b))); break;
          case "write": one(id, () -> gatt.writeCharacteristic(find(a, b), Base64.decode(c, Base64.NO_WRAP), BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE) == 0); break;
          case "handover": done(id, null, handed == null ? null : JSONObject.quote(handed)); handed = null; break;
          case "save": save(a, b); done(id, null, null); break;
          default: done(id, "知らない頼み: " + what, null);
        }
      } catch (Exception e) { done(id, String.valueOf(e.getMessage()), null); }
    });
  }
  private interface Job { void run() throws Exception; }
  private interface Ask { boolean start() throws Exception; }

  private void permitted(int id, Job job) {
    Runnable go = () -> { try { if (!adapter().isEnabled()) throw new Exception("Bluetooth がオフ"); job.run(); } catch (Exception e) { done(id, String.valueOf(e.getMessage()), null); } };
    if (app.front != null) app.front.allowed(go, () -> done(id, "Bluetooth を使う許可がない", null)); else go.run();
  }
  private BluetoothAdapter adapter() throws Exception {
    BluetoothAdapter a = app.getSystemService(BluetoothManager.class).getAdapter(); if (a == null) throw new Exception("このスマホに Bluetooth がない"); return a;
  }

  // A file of the owner's own, in the phone's download folder.
  private void save(String name, String text) throws Exception {
    ContentValues v = new ContentValues(); v.put(MediaStore.Downloads.DISPLAY_NAME, name); v.put(MediaStore.Downloads.MIME_TYPE, "application/json");
    Uri to = app.getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); if (to == null) throw new Exception("ファイルを作れない");
    try (OutputStream out = app.getContentResolver().openOutputStream(to)) { out.write(text.getBytes(StandardCharsets.UTF_8)); }
  }

  // Choosing: the owner sees what is near and taps one.
  private void choose(int id, JSONArray names, JSONArray services) throws Exception {
    if (app.front == null) throw new Exception("画面が開いていない");
    List<BluetoothDevice> found = new ArrayList<>(); List<String> foundNames = new ArrayList<>();
    ArrayAdapter<String> rows = new ArrayAdapter<>(app.front, android.R.layout.simple_list_item_1, foundNames);
    BluetoothLeScanner scanner = adapter().getBluetoothLeScanner();
    boolean[] answered = { false };
    ScanCallback see = new ScanCallback() {
      @Override public void onScanResult(int type, ScanResult r) {
        String name = r.getScanRecord() == null ? null : r.getScanRecord().getDeviceName(); if (name == null) name = r.getDevice().getName();
        if (!wanted(r, name, names, services)) return;
        for (int i = 0; i < found.size(); i++) if (found.get(i).getAddress().equals(r.getDevice().getAddress())) { if (name != null && !name.equals(foundNames.get(i))) { foundNames.set(i, name); rows.notifyDataSetChanged(); } return; }
        found.add(r.getDevice()); foundNames.add(name == null ? "名前のない機器" : name); rows.notifyDataSetChanged();
      }
      @Override public void onScanFailed(int code) { if (!answered[0]) { answered[0] = true; done(id, "探せない（" + code + "）", null); } }
    };
    new AlertDialog.Builder(app.front).setTitle("つなぐバンドをタップしてください（探しています…）")
        .setAdapter(rows, (d, i) -> { answered[0] = true; BluetoothDevice x = found.get(i); met.put(x.getAddress(), x); keep(x, foundNames.get(i)); done(id, null, device(x.getAddress(), foundNames.get(i)).toString()); })
        .setNegativeButton("やめる", null)
        .setOnDismissListener((d) -> { try { scanner.stopScan(see); } catch (RuntimeException e) { /* Bluetooth went off */ } if (!answered[0]) { answered[0] = true; done(id, "NotFoundError", null); } })
        .show();
    scanner.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), see);
  }
  private static boolean wanted(ScanResult r, String name, JSONArray names, JSONArray services) {
    for (int i = 0; i < names.length(); i++) if (name != null && name.startsWith(names.optString(i))) return true;
    List<ParcelUuid> has = r.getScanRecord() == null ? null : r.getScanRecord().getServiceUuids();
    for (int i = 0; i < services.length(); i++) if (has != null && has.contains(ParcelUuid.fromString(services.optString(i)))) return true;
    return false;
  }
  private static JSONObject device(String id, String name) { return new JSONObject(Map.of("id", id, "name", name)); }
  private void keep(BluetoothDevice d, String name) {
    int type = Build.VERSION.SDK_INT >= 35 ? d.getAddressType() : BluetoothDevice.ADDRESS_TYPE_PUBLIC;
    kept.edit().putString(d.getAddress(), type + " " + name).apply();
  }
  private JSONArray known() {
    JSONArray l = new JSONArray(); for (Map.Entry<String, ?> e : kept.getAll().entrySet()) l.put(device(e.getKey(), ((String) e.getValue()).split(" ", 2)[1])); return l;
  }
  private BluetoothDevice device(String address) throws Exception {
    if (met.containsKey(address)) return met.get(address);
    String k = kept.getString(address, null); if (k == null) throw new Exception("知らない機器");
    return adapter().getRemoteLeDevice(address, Integer.parseInt(k.split(" ", 2)[0]));
  }

  boolean busy() { return gatt != null || connecting != 0; }

  // Connected means: ready to talk (big packets asked for, services known).
  private void connect(int id, String address) throws Exception {
    over("つなぎ直し"); connecting = id; BluetoothDevice known = device(address); stay(); seek(id, known);
  }
  /** Stay awake while there is something to do with the band; also between two tries, for starting anew is not always allowed. */
  void stay() { if (gatt != null || connecting != 0) try { app.startService(new Intent(app, Stay.class)); } catch (RuntimeException e) { /* the app is behind another: go on all the same */ } }
  private void join(BluetoothDevice d) {
    gatt = d.connectGatt(app, false, back, BluetoothDevice.TRANSPORT_LE, BluetoothDevice.PHY_LE_1M_MASK, main); if (gatt == null) over("Bluetooth がオフ");
  }
  // Listen for the band first, then connect: far surer than calling a band that may not be listening. While it shares the heart rate
  // it goes by another name, "HUAWEI Band HR-" and the same ending, and perhaps by another address.
  private Runnable stopSeeking = () -> {};
  private void seek(int id, BluetoothDevice known) throws Exception {
    BluetoothLeScanner scanner = adapter().getBluetoothLeScanner(); if (scanner == null) { over("Bluetooth がオフ"); return; }
    String name = kept.getString(known.getAddress(), ""), end = name.substring(name.lastIndexOf('-') + 1); boolean[] done = { false };
    ScanCallback see = new ScanCallback() {
      @Override public void onScanResult(int type, ScanResult r) {
        String n = r.getScanRecord() == null ? null : r.getScanRecord().getDeviceName(); BluetoothDevice d = r.getDevice();
        if (!done[0] && (d.getAddress().equals(known.getAddress()) || (n != null && name.contains("-") && n.startsWith("HUAWEI Band HR") && n.endsWith("-" + end)))) { stopSeeking.run(); join(d); }
      }
      @Override public void onScanFailed(int code) { if (!done[0]) { stopSeeking.run(); join(known); } } // asked too often: call it unseen
    };
    stopSeeking = () -> { if (done[0]) return; done[0] = true; try { scanner.stopScan(see); } catch (RuntimeException e) { /* Bluetooth went off */ } };
    scanner.startScan(null, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), see);
    main.postDelayed(() -> { if (!done[0] && connecting == id) { stopSeeking.run(); join(known); // not heard (with the screen off, nothing is): call it unseen
      main.postDelayed(() -> { if (connecting == id) over("バンドの電波が見つからない"); }, 11000); } }, 11000);
  }
  private void over(String why) {
    BluetoothGatt g = gatt; boolean was = linked; int c = connecting, w = waiting; gatt = null; linked = false; connecting = waiting = 0;
    stopSeeking.run(); if (g != null) try { g.disconnect(); g.close(); } catch (RuntimeException e) { /* Bluetooth went off */ }
    main.postDelayed(() -> { if (gatt == null && connecting == 0) app.stopService(new Intent(app, Stay.class)); }, 20000);
    done(c, why, null); done(w, why, null); if (was) tell("gone", why);
    main.postDelayed(() -> { if (!busy()) app.rest(); }, 60000); // time for the page to finish: send, or connect again
  }
  private void one(int id, Ask ask) throws Exception {
    if (!linked) throw new Exception("バンドとつながっていない"); if (waiting != 0) throw new Exception("前の頼みが終わっていない");
    waiting = id; boolean ok = false; try { ok = ask.start(); } finally { if (!ok) waiting = 0; } if (!ok) throw new Exception("スマホが断った");
  }
  private void answer(int status) { int w = waiting; waiting = 0; done(w, status == 0 ? null : "うまくいかない（" + status + "）", null); }
  private BluetoothGattCharacteristic find(String service, String characteristic) throws Exception {
    BluetoothGattService s = gatt.getService(UUID.fromString(service)); BluetoothGattCharacteristic c = s == null ? null : s.getCharacteristic(UUID.fromString(characteristic));
    if (c == null) throw new Exception("その窓口がない"); return c;
  }
  private boolean listen(BluetoothGattCharacteristic c) throws Exception {
    BluetoothGattDescriptor d = c.getDescriptor(NOTIFY_ON); if (!gatt.setCharacteristicNotification(c, true) || d == null) return false;
    return gatt.writeDescriptor(d, (c.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0 ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE) == 0;
  }
  private final BluetoothGattCallback back = new BluetoothGattCallback() { // always on the main thread; what an old connection says is ignored
    @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
      if (g != gatt) return;
      if (state != BluetoothProfile.STATE_CONNECTED) over("切れた（" + status + "）"); else if (!g.requestMtu(517) && !g.discoverServices()) over("話を始められない");
    }
    @Override public void onMtuChanged(BluetoothGatt g, int mtu, int status) { if (g == gatt && !linked && !g.discoverServices()) over("話を始められない"); }
    @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
      if (g != gatt || linked) return; if (status != 0) { over("窓口が分からない（" + status + "）"); return; }
      JSONArray l = new JSONArray();
      try { for (BluetoothGattService s : g.getServices()) { JSONArray cs = new JSONArray(); for (BluetoothGattCharacteristic c : s.getCharacteristics()) cs.put(c.getUuid().toString()); l.put(new JSONObject().put("uuid", s.getUuid().toString()).put("has", cs)); } }
      catch (JSONException e) { over(e.getMessage()); return; }
      linked = true; int c = connecting; connecting = 0; done(c, null, l.toString());
    }
    @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) { if (g == gatt) answer(status); }
    @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) { if (g == gatt) answer(status); }
    @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] v) {
      if (g == gatt) script("event", "\"value\"", JSONObject.quote(c.getService().getUuid() + " " + c.getUuid() + " " + Base64.encodeToString(v, Base64.NO_WRAP)));
    }
  };
}

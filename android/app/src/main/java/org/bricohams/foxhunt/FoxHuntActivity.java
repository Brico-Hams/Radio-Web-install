package org.bricohams.foxhunt;

import android.Manifest;
import org.bricohams.radio.LocalizedActivity;
import org.bricohams.radio.R;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.os.Bundle;
import android.os.SystemClock;
import android.provider.Settings;
import android.text.InputType;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.SecureRandom;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Fox Hunt hunter screen: NFC tap -> signed event -> offline queue -> idempotent sync. Receive-only for RF: it never keys a
 * radio. The node key is random, app-private and never shown or logged; enrolment of the node id in the backend registry is
 * done out of band (BLOCKED until a backend is available).
 */
public final class FoxHuntActivity extends LocalizedActivity implements NfcAdapter.ReaderCallback, LocationListener {
    private static final String PREFS = "foxhunt";
    private static final int REQ_LOC = 7;
    private static final int MAX_QUEUE = 500;

    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private SharedPreferences prefs;
    private FoxHuntEngine engine;
    private FoxQueue queue;
    private String startError;
    private TextView log, status;
    private EditText player, tags, url, gameId;
    private volatile Location lastLocation;
    private volatile long lastLocationElapsedMs;
    private boolean locationAsked;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (12 * getResources().getDisplayMetrics().density);
        root.setPadding(pad, pad, pad, pad);
        status = new TextView(this);
        gameId = field(root, getString(R.string.fox_game), prefs.getString("gameId", "game1"));
        player = field(root, getString(R.string.fox_player), prefs.getString("player", ""));
        tags = field(root, getString(R.string.fox_tags), prefs.getString("tags", ""));
        tags.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        url = field(root, getString(R.string.fox_url), prefs.getString("url", "https://"));
        Button save = new Button(this);
        save.setText(R.string.fox_apply);
        save.setOnClickListener(v -> applyConfig());
        Button sync = new Button(this);
        sync.setText(R.string.fox_sync);
        sync.setOnClickListener(v -> syncNow());
        root.addView(save);
        root.addView(sync);
        root.addView(status);
        log = new TextView(this);
        root.addView(log);
        ScrollView sv = new ScrollView(this);
        sv.addView(root, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        sv.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            }
            return insets;
        });
        setContentView(sv);
        try {
            queue = loadQueue();
            engine = new FoxHuntEngine(nodeId(), nodeKey(), new SeqAllocator(new SeqFile()), queue);
            applyConfig();
        } catch (IOException | RuntimeException e) {
            startError = getString(R.string.fox_node_error, e.getMessage());
            status.setText(startError);
        }
    }

    private EditText field(LinearLayout root, String hint, String value) {
        EditText e = new EditText(this);
        e.setHint(hint);
        e.setText(value);
        root.addView(e);
        return e;
    }

    @Override protected void onResume() {
        super.onResume();
        NfcAdapter nfc = NfcAdapter.getDefaultAdapter(this);
        if (nfc == null || !nfc.isEnabled()) status.setText(R.string.fox_nfc_off);
        else nfc.enableReaderMode(this, this, NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_V
                | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK, null);
        startLocation();
        updateStatus();
    }

    @Override protected void onPause() {
        super.onPause();
        NfcAdapter nfc = NfcAdapter.getDefaultAdapter(this);
        if (nfc != null) nfc.disableReaderMode(this);
        LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm != null) lm.removeUpdates(this);
    }

    @Override protected void onDestroy() {
        super.onDestroy();
        io.shutdown();
    }

    private void startLocation() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            // Ask once per screen: a refusal comes back through onResume and would ask again forever.
            if (!locationAsked) {
                locationAsked = true;
                requestPermissions(new String[] {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, REQ_LOC);
            }
            return;
        }
        LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm != null && lm.getAllProviders().contains(LocationManager.GPS_PROVIDER))
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this);
    }

    @Override public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        super.onRequestPermissionsResult(code, perms, results);
        if (code == REQ_LOC) startLocation();
    }

    @Override public void onLocationChanged(Location l) {
        lastLocation = l;
        lastLocationElapsedMs = SystemClock.elapsedRealtime();
    }

    private PhoneFix currentFix() {
        Location l = lastLocation;
        if (l == null) return PhoneFix.NONE;
        long age = Math.max(0, SystemClock.elapsedRealtime() - lastLocationElapsedMs);
        boolean gnss = LocationManager.GPS_PROVIDER.equals(l.getProvider());
        return new PhoneFix(true, gnss, l.getLatitude(), l.getLongitude(), l.getTime() / 1000L, l.hasAccuracy() ? l.getAccuracy() : Float.NaN, age);
    }

    private boolean autoTime() {
        return Settings.Global.getInt(getContentResolver(), Settings.Global.AUTO_TIME, 0) == 1;
    }

    /** The saved queue or key could not be read: nothing is registered or sent, and the file is left as it is. */
    private boolean notReady() {
        if (engine != null) return false;
        runOnUiThread(() -> log.setText(startError + "\n" + log.getText()));
        return true;
    }

    @Override public void onTagDiscovered(Tag tag) {
        if (notReady()) return;
        byte[] id = tag.getId();
        io.execute(() -> {
            String msg;
            try {
                FoxHuntEngine.Result r = engine.onTag(id, currentFix(), autoTime(), System.currentTimeMillis() / 1000L, SystemClock.elapsedRealtime());
                msg = describe(r);
                if (r.status == FoxHuntEngine.Status.QUEUED) saveQueue();
            } catch (IOException e) {
                msg = getString(R.string.fox_storage_error, e.getMessage());
            }
            String shown = msg;
            runOnUiThread(() -> { log.setText(shown + "\n" + log.getText()); updateStatus(); });
        });
    }

    private String describe(FoxHuntEngine.Result r) {
        switch (r.status) {
            case QUEUED:
                return getString(R.string.fox_registered, r.event.fox, r.event.eventId())
                        + (r.timeUnverified ? getString(R.string.fox_time_unverified) : "")
                        + (r.noPosition ? getString(R.string.fox_no_position) : "");
            case UNKNOWN_TAG: return getString(R.string.fox_unknown_tag);
            case BAD_UID: return getString(R.string.fox_bad_uid);
            case NO_GAME: return getString(R.string.fox_no_game);
            case GAME_NOT_STARTED: return getString(R.string.fox_not_started);
            case GAME_ENDED: return getString(R.string.fox_ended);
            default: return getString(R.string.fox_repeat);
        }
    }

    private void applyConfig() {
        if (engine == null) return;
        try {
            Map<String, String> m = new LinkedHashMap<>();
            for (String line : tags.getText().toString().split("\n")) {
                String t = line.trim();
                if (t.isEmpty()) continue;
                int eq = t.indexOf('=');
                if (eq < 1) throw new IllegalArgumentException(getString(R.string.fox_bad_line, t));
                m.put(t.substring(0, eq), t.substring(eq + 1).trim());
            }
            String name = player.getText().toString().trim();
            engine.setGame(new GameConfig(gameId.getText().toString().trim(), gameId.getText().toString().trim(), name, 0, 0, m));
            prefs.edit().putString("gameId", gameId.getText().toString().trim()).putString("player", name)
                    .putString("tags", tags.getText().toString()).putString("url", url.getText().toString().trim()).apply();
            updateStatus();
        } catch (IllegalArgumentException e) {
            status.setText(getString(R.string.fox_config_invalid, e.getMessage()));
        }
    }

    private void updateStatus() {
        if (queue == null) return;
        status.setText(getString(R.string.fox_status, nodeId(), queue.pending().size()));
    }

    private void syncNow() {
        if (notReady()) return;
        final String target = url.getText().toString().trim();
        if (!target.startsWith("https://")) { log.setText(getString(R.string.fox_https_only) + "\n" + log.getText()); return; }
        io.execute(() -> {
            FoxSyncer.Report r = FoxSyncer.sync(queue, body -> post(target, body), SystemClock.elapsedRealtime());
            try { saveQueue(); } catch (IOException ignored) { }
            String m = getString(R.string.fox_sync_result, r.acked, r.duplicates, r.parked, r.retryLater);
            runOnUiThread(() -> { log.setText(m + "\n" + log.getText()); updateStatus(); });
        });
    }

    private static FoxSyncer.Response post(String base, String json) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base.replaceAll("/+$", "") + "/api/foxhunt/events").openConnection();
        try {
            c.setRequestMethod("POST");
            c.setConnectTimeout(8000);
            c.setReadTimeout(8000);
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/json");
            byte[] body = json.getBytes(StandardCharsets.UTF_8);
            try (OutputStream o = c.getOutputStream()) { o.write(body); }
            int code = c.getResponseCode();
            InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
            return new FoxSyncer.Response(code, in == null ? "" : new String(readAll(in), StandardCharsets.UTF_8));
        } finally {
            c.disconnect();
        }
    }

    /** Server replies only: they are short, so anything past 8 KB is dropped. */
    private static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[1024];
        int n;
        while (out.size() < 8192 && (n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toByteArray();
    }

    private File file(String name) { return new File(getFilesDir(), name); }

    private synchronized void saveQueue() throws IOException {
        writeAtomic(file("foxqueue.json"), queue.toJson().getBytes(StandardCharsets.UTF_8));
    }

    private FoxQueue loadQueue() throws IOException {
        File f = file("foxqueue.json");
        if (!f.exists()) return new FoxQueue(MAX_QUEUE);
        return FoxQueue.fromJson(new String(readFile(f), StandardCharsets.UTF_8), MAX_QUEUE);
    }

    private static byte[] readFile(File f) throws IOException {
        return Files.readAllBytes(f.toPath());
    }

    private static void writeAtomic(File f, byte[] data) throws IOException {
        File tmp = new File(f.getPath() + ".tmp");
        try (FileOutputStream o = new FileOutputStream(tmp)) { o.write(data); o.getFD().sync(); }
        if (!tmp.renameTo(f)) throw new IOException("No se pudo guardar " + f.getName());
    }

    /** Random per-install node identity: 6 random bytes as 12 uppercase hex characters. Never derived from hardware ids. */
    private String nodeId() {
        String id = prefs.getString("nodeId", null);
        if (id == null) {
            byte[] r = new byte[6];
            new SecureRandom().nextBytes(r);
            StringBuilder sb = new StringBuilder();
            for (byte v : r) sb.append(String.format(Locale.ROOT, "%02X", v & 255));
            id = sb.toString();
            prefs.edit().putString("nodeId", id).apply();
        }
        return id;
    }

    /** 32 random bytes kept in app-private storage (allowBackup=false). Wrapping with Android Keystore is a recommended hardening. */
    private byte[] nodeKey() throws IOException {
        File f = file("node.key");
        if (f.exists()) return readFile(f);
        byte[] k = new byte[32];
        new SecureRandom().nextBytes(k);
        writeAtomic(f, k);
        return k;
    }

    private final class SeqFile implements SeqAllocator.Persist {
        public long load() throws IOException {
            File f = file("seq.txt");
            return f.exists() ? Long.parseLong(new String(readFile(f), StandardCharsets.US_ASCII).trim()) : 0;
        }

        public void save(long v) throws IOException {
            writeAtomic(file("seq.txt"), Long.toString(v).getBytes(StandardCharsets.US_ASCII));
        }
    }

    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }

    // Abstract before API 29, so it must exist on minSdk 26.
    @Deprecated
    @Override public void onStatusChanged(String p, int s, Bundle e) { }
}

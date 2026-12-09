package app.zhangzhang.mobile;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** The native bridge is installed only in the bundled ledger. The hosted UI uses its own Activity. */
public final class MainActivity extends Activity {
    private static final String BASE = "https://ledger.invalid/";
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private WebView web;
    private LedgerDatabase db;
    private SessionVault sessions;
    private boolean preview;
    private boolean ready;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        db = new LedgerDatabase(this);
        sessions = new SessionVault(this);
        preview = getPackageName().endsWith(".preview");
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(248, 245, 238));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets p = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(p.left, p.top, p.right, p.bottom);
            } else v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(), insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView w, String url) { ready = url.equals(BASE + "index.html"); }
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                String url = r.getUrl().toString();
                if (url.startsWith(BASE)) {
                    String name = url.substring(BASE.length());
                    if (name.matches("index\\.html|style\\.css|ledger\\.js|app\\.js")) {
                        String mime = name.endsWith(".html") ? "text/html" : name.endsWith(".css") ? "text/css" : "application/javascript";
                        try { return new WebResourceResponse(mime, "UTF-8", getAssets().open("ledger/" + name)); }
                        catch (java.io.IOException missing) { /* reject missing assets */ }
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", null);
            }
        });
        web.addJavascriptInterface(new Bridge(), "Phone");
        setContentView(web);
        web.loadUrl(BASE + "index.html");
    }

    private final class Bridge {
        @JavascriptInterface public String snapshot() {
            try { return db.snapshot().toString(); } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public boolean commit(String changes) {
            try { db.apply(new JSONObject(changes)); return true; } catch (Exception e) { return false; }
        }
        @JavascriptInterface public String token(String owner) { return sessions.read(owner); }
        @JavascriptInterface public boolean saveToken(String owner, String value) { return sessions.save(owner, value); }
        @JavascriptInterface public String legacyOrigin() {
            return getSharedPreferences("connection", MODE_PRIVATE).getString("origin", "");
        }
        @JavascriptInterface public String origin(String value, boolean allowHttp) {
            try { return ServerAddress.parse(value, preview && allowHttp).origin; } catch (Exception e) { return ""; }
        }
        @JavascriptInterface public void hosted() { runOnUiThread(() -> startActivity(new Intent(MainActivity.this, ServerActivity.class))); }
        @JavascriptInterface public void request(int id, String base, String path, String body, String token) {
            network.execute(() -> {
                String response;
                HttpURLConnection connection = null;
                try {
                    ServerAddress server = ServerAddress.parse(base, preview);
                    if (!path.matches("(authorize|2fa/authorize|v1/users/profile/get|v1/accounts/list|v1/transaction/categories/list|v1/transactions/(list|get|add|modify|delete))\\.json(\\?[A-Za-z0-9_=&%-]+)?"))
                        throw new IllegalArgumentException();
                    connection = (HttpURLConnection)new URL(server.origin + "/api/" + path).openConnection();
                    connection.setInstanceFollowRedirects(false);
                    connection.setConnectTimeout(12000);
                    connection.setReadTimeout(20000);
                    connection.setUseCaches(false);
                    connection.setRequestProperty("Accept", "application/json");
                    connection.setRequestProperty("X-Timezone-Offset", Integer.toString(TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60000));
                    if (!token.isEmpty()) connection.setRequestProperty("Authorization", "Bearer " + token);
                    if (!body.isEmpty()) {
                        connection.setRequestMethod("POST");
                        connection.setDoOutput(true);
                        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                        connection.setFixedLengthStreamingMode(bytes.length);
                        try (OutputStream out = connection.getOutputStream()) { out.write(bytes); }
                    }
                    int code = connection.getResponseCode();
                    if (code >= 300 && code < 400) throw new IllegalArgumentException();
                    try (InputStream input = code >= 400 ? connection.getErrorStream() : connection.getInputStream()) {
                        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = input.read(buf)) != -1) {
                            if (bytes.size() + n > 16 * 1024 * 1024) throw new IllegalArgumentException();
                            bytes.write(buf, 0, n);
                        }
                        JSONObject result = new JSONObject(bytes.toString("UTF-8"));
                        result.put("httpStatus", code);
                        response = result.toString();
                    }
                } catch (Exception e) { response = "{\"success\":false,\"transportError\":true,\"errorMessage\":\"连接失败，本地账本已保留\"}"; }
                finally { if (connection != null) connection.disconnect(); }
                String argument = JSONObject.quote(response).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.receiveLedgerResponse(" + id + "," + argument + ")", null); });
            });
        }
    }

    @Override protected void onResume() { super.onResume(); if (ready) web.evaluateJavascript("window.ledgerResume && window.ledgerResume()", null); }
    @Override public void onBackPressed() {
        if (web == null) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.ledgerBack && window.ledgerBack()", answer -> { if (!"true".equals(answer)) finish(); });
    }
    @Override protected void onDestroy() {
        if (web != null) { web.removeJavascriptInterface("Phone"); web.destroy(); web = null; }
        network.shutdownNow(); db.close();
        super.onDestroy();
    }
}

package app.zhangzhang.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowInsets;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final int OPEN_DOCUMENT = 81;
    private SharedPreferences preferences;
    private volatile ServerAddress server;
    private FrameLayout container;
    private LinearLayout root;
    private ProgressBar progress;
    private TextView warning;
    private Button address;
    private WebView web;
    private ValueCallback<Uri[]> chooser;
    private boolean switching;
    private boolean chooserActive;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        preferences = getSharedPreferences("connection", MODE_PRIVATE);
        // Debug APK may use a deliberately confirmed private LAN HTTP address for isolated testing.
        try {
            server = ServerAddress.parse(preferences.getString("origin", ""), debugBuild());
        } catch (IllegalArgumentException invalid) {
            server = null;
        }
        setUpShell();
        if (server == null) showAddress();
        else openWeb();
    }

    private boolean debugBuild() {
        return (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private void setUpShell() {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(245, 242, 234));
        root.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets padding = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(padding.left, padding.top, padding.right, padding.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        address = new Button(this);
        address.setText("账账 · 服务器");
        address.setContentDescription("账账服务器设置");
        address.setTextColor(Color.rgb(58, 78, 69));
        address.setBackgroundColor(Color.TRANSPARENT);
        address.setOnClickListener(view -> showAddress());
        root.addView(address, new LinearLayout.LayoutParams(-1, dp(40)));

        warning = new TextView(this);
        warning.setPadding(dp(12), dp(6), dp(12), dp(6));
        warning.setTextColor(Color.rgb(80, 54, 25));
        warning.setBackgroundColor(Color.rgb(246, 228, 193));
        warning.setVisibility(View.GONE);
        root.addView(warning, new LinearLayout.LayoutParams(-1, -2));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setVisibility(View.GONE);
        root.addView(progress, new LinearLayout.LayoutParams(-1, dp(2)));

        container = new FrameLayout(this);
        root.addView(container, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(root);
    }

    private void showAddress() {
        if (switching) return;
        EditText input = new EditText(this);
        input.setSingleLine();
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        input.setHint("https://你的服务器域名");
        if (server != null) input.setText(server.origin);
        FrameLayout padding = new FrameLayout(this);
        padding.setPadding(dp(22), 0, dp(22), 0);
        padding.addView(input);
        AlertDialog dialog = new AlertDialog.Builder(this).setTitle("连接自己的账账")
                .setMessage(debugBuild() ? "请输入自托管账账的 HTTPS 地址。测试版也支持你信任的局域网 IPv4 地址。"
                        : "请输入自托管账账的 HTTPS 地址。")
                .setView(padding).setNegativeButton("取消", null).setPositiveButton("连接", null).create();
        dialog.setOnShowListener(unused -> {
            Runnable connect = () -> {
                ServerAddress next;
                try {
                    next = ServerAddress.parse(input.getText().toString(), debugBuild());
                } catch (IllegalArgumentException invalid) {
                    input.setError("请输入有效的服务器地址，不要附带账号、密码或参数。");
                    return;
                }
                if (next.origin.startsWith("http:") && (server == null || !next.origin.equals(server.origin))) {
                    new AlertDialog.Builder(this).setTitle("仅用于局域网测试")
                            .setMessage("HTTP 不加密。只应在你信任的网络和测试账本上使用，不要输入正式账本的账号。")
                            .setNegativeButton("取消", null).setPositiveButton("继续测试", (d, w) -> {
                                dialog.dismiss();
                                applyAddress(next);
                            }).show();
                } else {
                    dialog.dismiss();
                    applyAddress(next);
                }
            };
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(unused2 -> connect.run());
            input.setOnEditorActionListener((v, id, event) -> {
                if (id != EditorInfo.IME_ACTION_GO) return false;
                connect.run();
                return true;
            });
        });
        dialog.show();
    }

    private void applyAddress(ServerAddress next) {
        if (server != null && next.origin.equals(server.origin)) {
            openWeb();
            return;
        }
        switching = true;
        dropWeb();
        // Only persist the new address after retiring the previous server session.
        WebStorage.getInstance().deleteAllData();
        CookieManager.getInstance().removeAllCookies(removed -> {
            if (isFinishing() || isDestroyed()) return;
            CookieManager.getInstance().flush();
            server = next;
            preferences.edit().putString("origin", next.origin).apply();
            switching = false;
            openWeb();
        });
    }

    private void openWeb() {
        if (server == null) return;
        dropWeb();
        showNormalBanner();
        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSafeBrowsingEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (allowed(request.getUrl().toString())) return false;
                if (request.isForMainFrame()) notifyUser("已阻止打开其他服务器。");
                return true;
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (allowed(request.getUrl().toString())) return null;
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Blocked by origin policy",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }

            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (!allowed(url)) {
                    view.stopLoading();
                    view.clearHistory();
                    notifyUser("已阻止跳转到其他服务器。");
                } else {
                    showNormalBanner();
                }
            }

            @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, android.net.http.SslError error) {
                handler.cancel();
                showError("证书验证失败，请检查服务器的 HTTPS 证书。");
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showError("无法连接账账。检查服务器或网络，然后点这里重试。");
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400)
                    showError("服务器暂时无法打开账账。点这里重试。");
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) {
                if (view != web) return;
                progress.setProgress(value);
                progress.setVisibility(value < 100 ? View.VISIBLE : View.GONE);
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (view != web || !allowed(view.getUrl()) || chooser != null || chooserActive) {
                    callback.onReceiveValue(null);
                    return true;
                }
                chooser = callback;
                chooserActive = true;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE);
                // Some providers cannot resolve CSV/XLSX correctly, so let the web form validate the file.
                pick.setType("*/*");
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try {
                    startActivityForResult(pick, OPEN_DOCUMENT);
                } catch (ActivityNotFoundException missing) {
                    finishChooser(null);
                    chooserActive = false;
                    notifyUser("系统文件选择器不可用。");
                }
                return true;
            }
        });
        container.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(server.mobileUrl);
    }

    private boolean allowed(String url) {
        ServerAddress target = server;
        return target != null && url != null && target.allows(url);
    }

    private void showNormalBanner() {
        boolean insecure = server != null && server.origin.startsWith("http:");
        warning.setText(insecure ? "局域网 HTTP 测试 · 不要使用正式账本" : "");
        warning.setOnClickListener(null);
        warning.setVisibility(insecure ? View.VISIBLE : View.GONE);
    }

    private void showError(String message) {
        warning.setText(message);
        warning.setVisibility(View.VISIBLE);
        warning.setOnClickListener(v -> openWeb());
    }

    private void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != OPEN_DOCUMENT) return;
        chooserActive = false;
        Uri[] values = WebChromeClient.FileChooserParams.parseResult(result, data);
        if (values != null) {
            for (Uri value : values) {
                if (value == null || !"content".equals(value.getScheme())) {
                    values = null;
                    break;
                }
            }
        }
        finishChooser(web != null && allowed(web.getUrl()) ? values : null);
    }

    private void finishChooser(Uri[] results) {
        ValueCallback<Uri[]> callback = chooser;
        chooser = null;
        if (callback != null) callback.onReceiveValue(results);
    }

    private void dropWeb() {
        finishChooser(null);
        if (web == null) return;
        web.stopLoading();
        container.removeView(web);
        web.destroy();
        web = null;
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        dropWeb();
        super.onDestroy();
    }
}

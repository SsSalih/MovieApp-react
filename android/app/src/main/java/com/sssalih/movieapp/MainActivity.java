package com.sssalih.movieapp;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Siteyi sunucudan açar; sunucuya ulaşılamazsa ne yapılacağını söyler. */
public class MainActivity extends Activity {
    private static final Uri SERVER = Uri.parse(BuildConfig.SERVER_URL);

    private FrameLayout root;
    private WebView web;
    private View offline;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private boolean failed;
    private String failedUrl;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.background));
        root.addView(web);
        offline = offlineView();
        offline.setVisibility(View.GONE);
        root.addView(offline);
        setContentView(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // oturum burada tutulur
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setUserAgentString(settings.getUserAgentString() + " MovieApp/" + BuildConfig.VERSION_CODE); // site sürümü buradan bilir
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());

        if (state == null || web.restoreState(state) == null) web.loadUrl(BuildConfig.SERVER_URL);

        UpdateCheck.schedule(this);
        if (state == null && !updateFromNotification(getIntent())) askNotifications();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        updateFromNotification(intent);
    }

    /** Güncelleme bildirimine basılınca doğrudan indirip kurar. */
    private boolean updateFromNotification(Intent intent) {
        if (!UpdateCheck.ACTION_UPDATE.equals(intent.getAction())
                || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        AppUpdate.start(this);
        return true;
    }

    // Reddedilirse Android bir süre sonra kendisi sormayı bırakır.
    private void askNotifications() {
        if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 2);
        }
    }

    private View offlineView() {
        int gap = (int) (16 * getResources().getDisplayMetrics().density);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(gap * 2, gap, gap * 2, gap);
        box.setBackgroundColor(getColor(R.color.background));

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTextSize(22);
        title.setTextColor(getColor(R.color.text));
        title.setGravity(Gravity.CENTER);
        TextView text = new TextView(this);
        text.setText(R.string.offline_text);
        text.setTextSize(16);
        text.setTextColor(getColor(R.color.muted));
        text.setGravity(Gravity.CENTER);
        text.setPadding(0, gap / 2, 0, gap);
        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setAllCaps(false);
        retry.setOnClickListener(v -> retry());

        box.addView(title);
        box.addView(text);
        box.addView(retry, new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));

        Intent tailscale = getPackageManager().getLaunchIntentForPackage("com.tailscale.ipn");
        if (tailscale != null) {
            Button open = new Button(this);
            open.setText(R.string.open_tailscale);
            open.setAllCaps(false);
            open.setOnClickListener(v -> startActivity(tailscale));
            box.addView(open, new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        }
        return box;
    }

    private void retry() {
        web.loadUrl(failedUrl != null ? failedUrl : BuildConfig.SERVER_URL);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == AppUpdate.REQ_ALLOWED && getPackageManager().canRequestPackageInstalls()) AppUpdate.start(this);
    }

    @Override
    protected void onRestart() {
        super.onRestart();
        if (failed) retry(); // Tailscale açılıp geri dönüldüğünde kendiliğinden dener
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (!failed) web.saveState(out);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (fullscreen != null) hideFullscreen();
        else if (!failed && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        root.removeView(web);
        web.destroy();
        super.onDestroy();
    }

    private void hideFullscreen() {
        root.removeView(fullscreen);
        fullscreen = null;
        fullscreenCallback.onCustomViewHidden();
        showBars(true);
    }

    @SuppressWarnings("deprecation")
    private void showBars(boolean show) {
        if (android.os.Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars = getWindow().getInsetsController();
            if (bars == null) return;
            if (show) bars.show(WindowInsets.Type.systemBars());
            else bars.hide(WindowInsets.Type.systemBars());
        } else {
            getWindow().getDecorView().setSystemUiVisibility(show ? 0
                    : View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        }
    }

    private class Client extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if ("movieapp".equals(url.getScheme())) { // sitedeki "Güncelle" düğmesi
                if (request.isForMainFrame() && request.hasGesture()) AppUpdate.start(MainActivity.this);
                return true;
            }
            boolean ours = SERVER.getScheme().equals(url.getScheme()) && SERVER.getAuthority().equals(url.getAuthority());
            if (ours || !request.isForMainFrame()) return false;
            if (request.hasGesture() && ("https".equals(url.getScheme()) || "http".equals(url.getScheme()))) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, url));
                } catch (ActivityNotFoundException ignored) {
                    // tarayıcı yoksa yapılacak bir şey yok
                }
            }
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            failed = false;
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) return;
            failed = true;
            failedUrl = request.getUrl().toString();
            offline.setVisibility(View.VISIBLE);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            if (!failed) offline.setVisibility(View.GONE);
        }
    }

    private class Chrome extends WebChromeClient {
        @Override
        public void onShowCustomView(View view, CustomViewCallback callback) {
            if (fullscreen != null) {
                callback.onCustomViewHidden();
                return;
            }
            fullscreen = view;
            fullscreenCallback = callback;
            root.addView(view);
            showBars(false);
        }

        @Override
        public void onHideCustomView() {
            if (fullscreen != null) hideFullscreen();
        }
    }
}

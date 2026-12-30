package com.sssalih.movieapp;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.widget.Toast;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Sunucudaki APK'yı indirip kurar. Yeni sürüm olduğunu site haber verir.
 * Android yalnızca kurulu uygulamayla aynı anahtarla imzalanmış APK'yı kabul eder.
 */
public class AppUpdate extends BroadcastReceiver {
    static final int REQ_ALLOWED = 1;
    private static final String RESULT = "com.sssalih.movieapp.KURULUM";
    private static final AtomicBoolean RUNNING = new AtomicBoolean();

    static void start(Activity activity) {
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            toast(activity, R.string.update_allow);
            activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + activity.getPackageName())), REQ_ALLOWED);
            return;
        }
        if (!RUNNING.compareAndSet(false, true)) return;
        UpdateCheck.dismiss(activity);
        toast(activity, R.string.update_loading);
        Context context = activity.getApplicationContext();
        new Thread(() -> {
            try {
                install(context);
            } catch (IOException | RuntimeException e) {
                activity.runOnUiThread(() -> toast(context, R.string.update_no_download));
            } finally {
                RUNNING.set(false);
            }
        }).start();
    }

    private static void install(Context context) throws IOException {
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        for (PackageInstaller.SessionInfo old : installer.getMySessions()) installer.abandonSession(old.getSessionId());
        PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        // Android 12'den itibaren uygun olduğunda ayrıca onay sorulmaz.
        if (Build.VERSION.SDK_INT >= 31) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try {
                download(session);
            } catch (IOException e) {
                session.abandon();
                throw e;
            }
            // Android sonucu bu intent'e ekler, bu yüzden değiştirilebilir olmalı.
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(context, 0,
                    new Intent(context, AppUpdate.class).setAction(RESULT), flags).getIntentSender());
        }
    }

    private static void download(PackageInstaller.Session session) throws IOException {
        HttpURLConnection connection =
                (HttpURLConnection) new URL(BuildConfig.SERVER_URL + "/app/MovieApp.apk").openConnection();
        connection.setConnectTimeout(5000);
        connection.setReadTimeout(20000);
        connection.setUseCaches(false);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("APK yok");
            try (InputStream in = connection.getInputStream(); OutputStream out = session.openWrite("app", 0, -1)) {
                byte[] buffer = new byte[16384];
                for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
                session.fsync(out);
            }
        } finally {
            connection.disconnect();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) {
            UpdateCheck.schedule(context);
            UpdateCheck.dismiss(context);
            toast(context, R.string.update_done); // Android güncellerken uygulamayı kapatır
            return;
        }
        if (!RESULT.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent question = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (question != null) context.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) {
            toast(context, R.string.update_failed);
        }
    }

    private static void toast(Context context, int text) {
        Toast.makeText(context, text, Toast.LENGTH_LONG).show();
    }
}

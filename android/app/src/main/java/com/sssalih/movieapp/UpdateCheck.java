package com.sssalih.movieapp;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/**
 * Uygulama kapalıyken saatte bir yeni sürüme bakar, varsa bildirim gösterir.
 * Sunucuya ulaşmak için Tailscale açık olmalı; değilse bir sonraki saatte yeniden bakar.
 */
public class UpdateCheck extends JobService {
    static final String ACTION_UPDATE = "com.sssalih.movieapp.GUNCELLE";
    private static final int JOB = 1;
    private static final int NOTIFICATION = 1;
    private static final String CHANNEL = "guncelleme";
    private static final String NOTIFIED = "bildirilen";
    private static final long HOUR = 60 * 60 * 1000L;

    private volatile Thread worker;

    static void schedule(Context context) {
        JobScheduler jobs = context.getSystemService(JobScheduler.class);
        if (jobs.getPendingJob(JOB) != null) return; // yeniden kurmak saati başa sarar
        jobs.schedule(new JobInfo.Builder(JOB, new ComponentName(context, UpdateCheck.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(HOUR)
                .setPersisted(true)
                .build());
    }

    static void dismiss(Context context) {
        context.getSystemService(NotificationManager.class).cancel(NOTIFICATION);
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        worker = new Thread(() -> {
            try {
                check();
            } catch (IOException | JSONException | RuntimeException e) {
                // Tailscale kapalı ya da sunucu yok: bir sonraki denetimde yeniden bakılır
            }
            jobFinished(params, false);
        });
        worker.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        if (worker != null) worker.interrupt();
        return false;
    }

    private void check() throws IOException, JSONException {
        JSONObject latest = new JSONObject(read(BuildConfig.SERVER_URL + "/app/latest.json"));
        int code = latest.getInt("code");
        if (code <= BuildConfig.VERSION_CODE) {
            dismiss(this);
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        SharedPreferences prefs = getSharedPreferences("guncelleme", MODE_PRIVATE);
        // Her sürüm bir kez bildirilir; kaydırılıp atılan bildirim saatte bir geri gelmez.
        if (prefs.getInt(NOTIFIED, 0) >= code || !manager.areNotificationsEnabled()) return;

        manager.createNotificationChannel(new NotificationChannel(CHANNEL,
                getString(R.string.update_channel), NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).setAction(ACTION_UPDATE),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        String text = (latest.optString("notes") + " " + getString(R.string.update_tap)).trim();
        manager.notify(NOTIFICATION, new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_update)
                .setContentTitle(getString(R.string.update_ready, latest.optString("name")))
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
        prefs.edit().putInt(NOTIFIED, code).apply();
    }

    private static String read(String url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(5000);
        connection.setReadTimeout(10000);
        connection.setUseCaches(false);
        try {
            if (connection.getResponseCode() != 200) throw new IOException("Sürüm bilgisi yok");
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[4096];
                for (int n; (n = in.read(buffer)) > 0; ) {
                    out.write(buffer, 0, n);
                    if (out.size() > 65536) throw new IOException("Sürüm bilgisi çok büyük");
                }
                return new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } finally {
            connection.disconnect();
        }
    }
}

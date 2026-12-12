package com.dimacode.nebula;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Nebula для Android.
 *
 * Интерфейс лежит внутри APK и открывается с origin
 * https://appassets.androidplatform.net — WebView разрешает getUserMedia
 * для голосовых и звонков. Профиль и переписка хранятся в localStorage/IndexedDB
 * этого WebView, а сообщения идут через публичный MQTT-relay по WSS.
 *
 * Foreground-сервис держит процесс живым, когда приложение свёрнуто.
 */
public class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int REQ_FILE = 7;
    private static final int REQ_AUDIO = 8;
    private static final int REQ_NOTIFY = 9;
    private static final String MSG_CHANNEL = "nebula_messages";

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private PermissionRequest pendingPermission;
    private String pendingCode;
    private String pendingFriendId;
    private boolean pageReady;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setStatusBarColor(0xFF090B10);
        getWindow().setNavigationBarColor(0xFF090B10);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        createMessageChannel();
        handleIntent(getIntent());
        requestAppPermissions();
        startBackgroundService();

        web = new WebView(this);
        web.setBackgroundColor(0xFF090B10);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setUseWideViewPort(false);
        settings.setLoadWithOverviewMode(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " NebulaAndroid/2.0");

        web.addJavascriptInterface(new AndroidBridge(), "NebulaAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri != null && ORIGIN.equals(uri.getScheme() + "://" + uri.getHost())) {
                    String path = uri.getPath();
                    if (path == null || path.isEmpty() || "/".equals(path)) path = "/index.html";
                    if (path.startsWith("/")) path = path.substring(1);
                    if (path.contains("..")) return notFound();
                    try {
                        InputStream stream = getAssets().open(path);
                        return new WebResourceResponse(mimeOf(path), "UTF-8", stream);
                    } catch (IOException e) {
                        return notFound();
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() == null ? "" : uri.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                    // Нет приложения для обработки ссылки.
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                if (pendingCode != null) {
                    injectDeepLink(pendingCode);
                    pendingCode = null;
                }
                if (pendingFriendId != null) {
                    injectOpenChat(pendingFriendId);
                    pendingFriendId = null;
                }
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (Build.VERSION.SDK_INT >= 23
                                && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                            pendingPermission = request;
                            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
                        } else {
                            request.grant(request.getResources());
                        }
                    }
                });
            }

            @Override
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent;
                try {
                    intent = params.createIntent();
                } catch (Exception e) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.setType("*/*");
                }
                try {
                    startActivityForResult(Intent.createChooser(intent, "Выбрать файл"), REQ_FILE);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        setContentView(web);
        web.loadUrl(ORIGIN + "/index.html");
    }

    /* ── Разрешения ─────────────────────────────────────────── */

    private void requestAppPermissions() {
        if (Build.VERSION.SDK_INT < 23) return;
        java.util.ArrayList<String> list = new java.util.ArrayList<>();
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            list.add(Manifest.permission.RECORD_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            list.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!list.isEmpty()) {
            requestPermissions(list.toArray(new String[0]), REQ_NOTIFY);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_AUDIO && pendingPermission != null) {
            boolean granted = false;
            for (int i = 0; i < permissions.length && i < grantResults.length; i++) {
                if (Manifest.permission.RECORD_AUDIO.equals(permissions[i])
                        && grantResults[i] == PackageManager.PERMISSION_GRANTED) {
                    granted = true;
                }
            }
            if (granted) pendingPermission.grant(pendingPermission.getResources());
            else pendingPermission.deny();
            pendingPermission = null;
        }
    }

    /* ── Фоновый сервис ─────────────────────────────────────── */

    private void startBackgroundService() {
        try {
            Intent service = new Intent(this, NebulaService.class);
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(service);
            else startService(service);
        } catch (Exception ignored) {
            // Без сервиса приложение продолжит работать, пока открыто.
        }
    }

    private void createMessageChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null && manager.getNotificationChannel(MSG_CHANNEL) == null) {
                NotificationChannel channel = new NotificationChannel(
                        MSG_CHANNEL, "Сообщения Nebula", NotificationManager.IMPORTANCE_HIGH);
                channel.setDescription("Новые сообщения и заявки в друзья");
                channel.enableVibration(true);
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void showMessageNotification(String title, String body, String friendId) {
        try {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            if (Build.VERSION.SDK_INT >= 24 && !manager.areNotificationsEnabled()) return;

            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            if (friendId != null) open.putExtra("friend_id", friendId);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            int requestCode = Math.abs((friendId == null ? title : friendId).hashCode());
            PendingIntent pending = PendingIntent.getActivity(this, requestCode, open, flags);

            Notification.Builder builder;
            if (Build.VERSION.SDK_INT >= 26) builder = new Notification.Builder(this, MSG_CHANNEL);
            else builder = new Notification.Builder(this);

            builder.setContentTitle(title == null ? "Nebula" : title)
                    .setContentText(body == null ? "" : body)
                    .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                    .setSmallIcon(android.R.drawable.stat_notify_chat)
                    .setContentIntent(pending)
                    .setAutoCancel(true)
                    .setDefaults(Notification.DEFAULT_SOUND | Notification.DEFAULT_VIBRATE)
                    .setPriority(Notification.PRIORITY_HIGH);
            if (Build.VERSION.SDK_INT >= 21) builder.setColor(0xFF7C86F5);
            int id = Math.abs(((friendId == null ? "" : friendId) + "|" + title).hashCode());
            manager.notify(id, builder.build());
        } catch (Exception ignored) {
            // Уведомления могут быть отключены пользователем.
        }
    }

    /* ── Мост JavaScript ────────────────────────────────────── */

    private class AndroidBridge {
        @JavascriptInterface
        public void notify(String title, String body, String friendId) {
            showMessageNotification(title, body, friendId);
        }

        @JavascriptInterface
        public void openChat(String friendId) {
            pendingFriendId = friendId;
            if (pageReady) {
                injectOpenChat(friendId);
                pendingFriendId = null;
            }
        }

        @JavascriptInterface
        public void saveBase64(final String base64, final String name, final String mime) {
            new Thread(new Runnable() {
                @Override
                public void run() {
                    final String path = writeDownload(base64, name, mime);
                    runOnUiThread(new Runnable() {
                        @Override
                        public void run() {
                            showMessageNotification("Nebula", path != null
                                    ? "Файл сохранён: " + name
                                    : "Не удалось сохранить файл", null);
                        }
                    });
                }
            }).start();
        }
    }

    private String writeDownload(String base64, String name, String mime) {
        try {
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            String safe = (name == null || name.trim().isEmpty()) ? "nebula-file" : name.replaceAll("[\\\\/:*?\"<>|]", "_");
            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                values.put(MediaStore.MediaColumns.MIME_TYPE, mime == null ? "application/octet-stream" : mime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Nebula");
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);
                ContentResolver resolver = getContentResolver();
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) return null;
                OutputStream out = resolver.openOutputStream(uri);
                if (out == null) return null;
                out.write(bytes);
                out.close();
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                return uri.toString();
            }
            File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Nebula");
            if (!dir.exists() && !dir.mkdirs()) return null;
            File file = new File(dir, safe);
            FileOutputStream out = new FileOutputStream(file);
            out.write(bytes);
            out.close();
            return file.getAbsolutePath();
        } catch (Exception e) {
            return null;
        }
    }

    /* ── Deep link и переходы ───────────────────────────────── */

    private void handleIntent(Intent intent) {
        if (intent == null) return;
        String friendId = intent.getStringExtra("friend_id");
        if (friendId != null && !friendId.isEmpty()) {
            pendingFriendId = friendId;
            intent.removeExtra("friend_id");
        }
        Uri data = intent.getData();
        if (data == null) return;
        String scheme = data.getScheme() == null ? "" : data.getScheme();
        if (!"nebula".equalsIgnoreCase(scheme)) return;
        String code = data.getQueryParameter("code");
        if (code == null) code = data.getQueryParameter("add");
        if (code == null) {
            String path = data.getPath();
            if (path != null) {
                String[] parts = path.split("/");
                for (int i = parts.length - 1; i >= 0; i--) {
                    if (parts[i] != null && !parts[i].isEmpty()) { code = parts[i]; break; }
                }
            }
        }
        if (code == null && data.getHost() != null && !"add".equalsIgnoreCase(data.getHost())) {
            code = data.getHost();
        }
        if (code != null) {
            String normalized = code.toUpperCase().replaceAll("[^0-9A-Z]", "");
            if (normalized.startsWith("NEBULA")) normalized = normalized.substring(6);
            else if (normalized.startsWith("NBL") && normalized.length() > 24) normalized = normalized.substring(3);
            if (normalized.length() == 24) {
                pendingCode = normalized;
                if (pageReady) {
                    injectDeepLink(normalized);
                    pendingCode = null;
                }
            }
        }
    }

    private void injectDeepLink(String code) {
        if (web == null) return;
        web.evaluateJavascript("window.NebulaDeepLink && NebulaDeepLink('" + code.replace("'", "") + "')", null);
    }

    private void injectOpenChat(String friendId) {
        if (web == null) return;
        String safe = friendId == null ? "" : friendId.replace("'", "");
        web.evaluateJavascript("(function(){try{var id='" + safe + "';if(!window.NebulaUI)return;"
                + "if(window.NebulaStore&&NebulaStore.getGroup&&NebulaStore.getGroup(id))NebulaUI.openGroup(id);"
                + "else NebulaUI.openChat(id);}catch(e){}})()", null);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
        if (pageReady) {
            if (pendingCode != null) { injectDeepLink(pendingCode); pendingCode = null; }
            if (pendingFriendId != null) { injectOpenChat(pendingFriendId); pendingFriendId = null; }
        }
    }

    @Override
    public void onBackPressed() {
        if (web == null) { moveTaskToBack(true); return; }
        web.evaluateJavascript(
                "(function(){try{return !!(window.NebulaUI && NebulaUI.onAndroidBack());}catch(e){return false;}})()",
                new ValueCallback<String>() {
                    @Override
                    public void onReceiveValue(String value) {
                        if (!"true".equals(value)) moveTaskToBack(true);
                    }
                });
    }

    /* ── Жизненный цикл ─────────────────────────────────────── */

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            web.resumeTimers();
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Не вызываем web.onPause(): иначе MQTT и таймеры остановятся
        // и сообщения перестанут приходить в фоне.
        if (web != null) web.resumeTimers();
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.loadUrl("about:blank");
            web.removeJavascriptInterface("NebulaAndroid");
            web.destroy();
            web = null;
        }
        if (isFinishing()) {
            try { stopService(new Intent(this, NebulaService.class)); } catch (Exception ignored) { }
        }
        super.onDestroy();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    result = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        result[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            if (fileCallback != null) fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    private static WebResourceResponse notFound() {
        return new WebResourceResponse(
                "text/plain", "UTF-8", 404, "Not Found", null,
                new ByteArrayInputStream("Not found".getBytes()));
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase();
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".ogg")) return "audio/ogg";
        if (p.endsWith(".webm")) return "audio/webm";
        return "application/octet-stream";
    }
}

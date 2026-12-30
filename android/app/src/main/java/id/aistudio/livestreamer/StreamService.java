package id.aistudio.livestreamer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import androidx.core.app.NotificationCompat;

import com.pedro.common.ConnectChecker;
import com.pedro.library.multiple.MultiDisplay;
import com.pedro.library.multiple.MultiType;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class StreamService extends Service {
    public static final String ACTION_START = "id.aistudio.livestreamer.stream.START";
    public static final String ACTION_STOP = "id.aistudio.livestreamer.stream.STOP";
    public static final String ACTION_BACKGROUND = "id.aistudio.livestreamer.stream.BACKGROUND";
    public static final String ACTION_RESUME = "id.aistudio.livestreamer.stream.RESUME";
    public static final String EXTRA_TARGETS = "targets";
    public static final String EXTRA_RESULT_CODE = "projectionResultCode";
    public static final String EXTRA_RESULT_DATA = "projectionResultData";
    public static final String PREFERENCES = "live_stream_state";
    public static final String KEY_TARGETS = "targets";
    public static final String KEY_STANDBY_URI = "standbyUri";
    public static final String KEY_TIMEOUT_DISCONNECTED = "isDisconnectedByTimeout";

    private static final String CHANNEL_ID = "live_stream";
    private static final int NOTIFICATION_ID = 2301;
    private static final long BACKGROUND_TIMEOUT_MS = 180_000L;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeoutRunnable = this::disconnectAfterTimeout;
    private MultiDisplay multiDisplay;
    private int targetCount;
    private boolean backgroundTimerRunning;

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_START.equals(action)) {
            startMultistream(intent);
        } else if (ACTION_STOP.equals(action)) {
            stopStream(false);
        } else if (ACTION_BACKGROUND.equals(action)) {
            startBackgroundTimeout();
        } else if (ACTION_RESUME.equals(action)) {
            if (multiDisplay == null) stopSelf();
            else cancelBackgroundTimeout();
        }
        return START_NOT_STICKY;
    }

    private void startMultistream(Intent intent) {
        startAsForeground();
        try {
            JSONArray targets = AndroidStreamBridge.parseTargets(
                    intent.getStringExtra(EXTRA_TARGETS));
            int resultCode = intent.getIntExtra(EXTRA_RESULT_CODE, 0);
            Intent resultData = getProjectionData(intent);
            if (targets.length() == 0 || resultData == null) {
                notifyStreamStatus("invalid_projection_or_targets");
                stopSelf();
                return;
            }

            getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit()
                    .putString(KEY_TARGETS, targets.toString())
                    .putBoolean(KEY_TIMEOUT_DISCONNECTED, false)
                    .apply();

            targetCount = targets.length();
            ConnectChecker[] checkers = new ConnectChecker[targetCount];
            for (int i = 0; i < targetCount; i++) {
                checkers[i] = createConnectChecker(i);
            }

            multiDisplay = new MultiDisplay(this, true, checkers, null, null, null);
            multiDisplay.setIntentResult(resultCode, resultData);
            DisplayMetrics metrics = new DisplayMetrics();
            WindowManager windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
            windowManager.getDefaultDisplay().getMetrics(metrics);

            boolean videoReady = multiDisplay.prepareVideo(
                    720, 1280, 30, 2_500_000, 0, metrics.densityDpi);
            boolean audioReady = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? multiDisplay.prepareInternalAudio(128_000, 44_100, true)
                    : multiDisplay.prepareAudio(128_000, 44_100, true, false, false);
            if (!videoReady || !audioReady) {
                notifyStreamStatus("encoder_initialization_failed");
                stopStream(false);
                return;
            }

            for (int i = 0; i < targetCount; i++) {
                multiDisplay.startStream(MultiType.RTMP, i, targets.getString(i));
            }
            notifyStreamStatus("connecting");
        } catch (JSONException | IllegalStateException error) {
            notifyStreamStatus("stream_start_failed");
            stopStream(false);
        }
    }

    private Intent getProjectionData(Intent source) {
        if (Build.VERSION.SDK_INT >= 33) {
            return source.getParcelableExtra(EXTRA_RESULT_DATA, Intent.class);
        }
        return source.getParcelableExtra(EXTRA_RESULT_DATA);
    }

    private ConnectChecker createConnectChecker(int index) {
        return new ConnectChecker() {
            @Override
            public void onConnectionStarted(String url) {
                sendTargetEvent(index, "connecting", url);
            }

            @Override
            public void onConnectionSuccess() {
                sendTargetEvent(index, "connected", "");
            }

            @Override
            public void onConnectionFailed(String reason) {
                sendTargetEvent(index, "failed", reason);
            }

            @Override
            public void onDisconnect() {
                sendTargetEvent(index, "disconnected", "");
            }

            @Override
            public void onAuthError() {
                sendTargetEvent(index, "auth_error", "");
            }

            @Override
            public void onAuthSuccess() {
                sendTargetEvent(index, "auth_success", "");
            }
        };
    }

    private void sendTargetEvent(int index, String status, String detail) {
        JSONObject event = new JSONObject();
        try {
            event.put("type", "stream_target");
            event.put("index", index);
            event.put("status", status);
            event.put("detail", detail);
        } catch (JSONException error) {
            return;
        }
        MainActivity.dispatchJsEvent(event.toString());
    }

    private void startAsForeground() {
        Notification notification = buildNotification("Siarkan langsung aktif");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private Notification buildNotification(String message) {
        Intent launchIntent = new Intent(this, MainActivity.class);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this, 0, launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle("AI Live Streamer")
                .setContentText(message)
                .setContentIntent(pendingIntent)
                .setOngoing(true)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "Siaran langsung", NotificationManager.IMPORTANCE_LOW);
        channel.setDescription("Status layanan siaran langsung dan timeout privasi");
        getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    private void startBackgroundTimeout() {
        if (multiDisplay == null || backgroundTimerRunning) return;
        backgroundTimerRunning = true;
        handler.removeCallbacks(timeoutRunnable);
        handler.postDelayed(timeoutRunnable, BACKGROUND_TIMEOUT_MS);
        notifyStreamStatus("background_timeout_started");
    }

    private void cancelBackgroundTimeout() {
        if (!backgroundTimerRunning) return;
        backgroundTimerRunning = false;
        handler.removeCallbacks(timeoutRunnable);
        notifyStreamStatus("resumed");
    }

    private void disconnectAfterTimeout() {
        if (!backgroundTimerRunning) return;
        getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit()
                .putBoolean(KEY_TIMEOUT_DISCONNECTED, true).apply();
        postTimeoutNotification();
        stopStream(true);
    }

    private void postTimeoutNotification() {
        Notification notification = buildNotification(
                "Siaran terputus: aplikasi ditinggal lebih dari 3 menit");
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.notify(NOTIFICATION_ID + 1, notification);
    }

    private void notifyStreamStatus(String status) {
        JSONObject event = new JSONObject();
        try {
            event.put("type", "stream_status");
            event.put("status", status);
        } catch (JSONException error) {
            return;
        }
        MainActivity.dispatchJsEvent(event.toString());
    }

    private void stopStream(boolean fromTimeout) {
        handler.removeCallbacks(timeoutRunnable);
        backgroundTimerRunning = false;
        if (multiDisplay != null) {
            for (int i = 0; i < targetCount; i++) {
                multiDisplay.stopStream(MultiType.RTMP, i);
            }
            multiDisplay = null;
        }
        notifyStreamStatus(fromTimeout ? "disconnected_by_timeout" : "stopped");
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(timeoutRunnable);
        if (multiDisplay != null) {
            for (int i = 0; i < targetCount; i++) {
                multiDisplay.stopStream(MultiType.RTMP, i);
            }
            multiDisplay = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

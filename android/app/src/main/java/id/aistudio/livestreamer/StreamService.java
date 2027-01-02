package id.aistudio.livestreamer;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.media.audiofx.AcousticEchoCanceler;
import android.media.audiofx.AudioEffect;
import android.media.audiofx.NoiseSuppressor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import androidx.core.app.NotificationCompat;

import com.pedro.common.ConnectChecker;
import com.pedro.encoder.input.audio.CustomAudioEffect;
import com.pedro.library.multiple.MultiDisplay;
import com.pedro.library.multiple.MultiFromFile;
import com.pedro.library.multiple.MultiType;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;

public class StreamService extends Service {
    public static final String ACTION_START = "id.aistudio.livestreamer.stream.START";
    public static final String ACTION_STOP = "id.aistudio.livestreamer.stream.STOP";
    public static final String ACTION_BACKGROUND = "id.aistudio.livestreamer.stream.BACKGROUND";
    public static final String ACTION_RESUME = "id.aistudio.livestreamer.stream.RESUME";
    public static final String ACTION_RESUME_STUDIO = "id.aistudio.livestreamer.stream.RESUME_STUDIO";
    public static final String ACTION_RECAPTURE = "id.aistudio.livestreamer.stream.RECAPTURE";
    public static final String EXTRA_TARGETS = "targets";
    public static final String EXTRA_RESULT_CODE = "projectionResultCode";
    public static final String EXTRA_RESULT_DATA = "projectionResultData";
    public static final String PREFERENCES = "live_stream_state";
    public static final String KEY_TARGETS = "targets";
    public static final String KEY_STANDBY_URI = "standbyUri";
    public static final String KEY_TIMEOUT_DISCONNECTED = "isDisconnectedByTimeout";
    public static final String KEY_ACTIVE = "isActive";
    public static final String KEY_BACKGROUNDED = "isBackgrounded";

    private static final String CHANNEL_ID = "live_stream";
    private static final String TAG = "StreamService";
    private static final int NOTIFICATION_ID = 2301;
    private static final long BACKGROUND_TIMEOUT_MS = 180_000L;
    private static final int AUDIO_SAMPLE_RATE = 44_100;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable timeoutRunnable = this::disconnectAfterTimeout;
    private MultiDisplay multiDisplay;
    private MultiFromFile standbyStream;
    private ConnectChecker[] connectCheckers;
    private String[] targetUrls;
    private int targetCount;
    private boolean backgroundTimerRunning;
    private boolean waitingForProjectionConsent;
    private AudioRecord microphoneMixerRecorder;
    private AcousticEchoCanceler microphoneEchoCanceler;
    private NoiseSuppressor microphoneNoiseSuppressor;
    private volatile boolean microphoneReadErrorReported;
    private volatile long lastAudioLevelDispatchMs;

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
        } else if (ACTION_RECAPTURE.equals(action)) {
            recreateDisplaySource(intent);
        } else if (ACTION_RESUME.equals(action)) {
            if (isSessionActive() && isSessionBackgrounded()) {
                notifyStreamStatus("resume_available");
            } else if (!isSessionActive()) {
                notifyStreamStatus("session_inactive");
                if (multiDisplay == null && standbyStream == null && !waitingForProjectionConsent) {
                    stopSelf();
                }
            } else if (multiDisplay == null && standbyStream == null && !waitingForProjectionConsent) {
                stopSelf();
            }
        } else if (ACTION_RESUME_STUDIO.equals(action)) {
            if (isSessionActive() && (backgroundTimerRunning || isSessionBackgrounded())) {
                if (multiDisplay == null && standbyStream == null && !restoreTargetState()) {
                    notifyStreamStatus("resume_unavailable");
                    return START_NOT_STICKY;
                }
                if (!backgroundTimerRunning) {
                    backgroundTimerRunning = true;
                    startAsForeground();
                    handler.removeCallbacks(timeoutRunnable);
                    handler.postDelayed(timeoutRunnable, BACKGROUND_TIMEOUT_MS);
                }
                requestScreenCaptureRefresh();
            } else {
                notifyStreamStatus("resume_unavailable");
            }
        }
        return START_NOT_STICKY;
    }

    private void startMultistream(Intent intent) {
        stopStandbyStream();
        stopStreams(multiDisplay);
        if (multiDisplay != null) multiDisplay.stopStream();
        stopMicrophoneMixer();
        multiDisplay = null;
        backgroundTimerRunning = false;
        handler.removeCallbacks(timeoutRunnable);
        startAsForeground();
        waitingForProjectionConsent = false;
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
                    .putBoolean(KEY_BACKGROUNDED, false)
                    .putBoolean(KEY_ACTIVE, true)
                    .apply();

            targetCount = targets.length();
            targetUrls = new String[targetCount];
            connectCheckers = new ConnectChecker[targetCount];
            for (int i = 0; i < targetCount; i++) {
                targetUrls[i] = targets.getString(i);
                connectCheckers[i] = createConnectChecker(i);
            }

            multiDisplay = new MultiDisplay(this, true, connectCheckers, null, null, null);
            multiDisplay.setIntentResult(resultCode, resultData);
            DisplayMetrics metrics = new DisplayMetrics();
            WindowManager windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
            windowManager.getDefaultDisplay().getMetrics(metrics);

            boolean videoReady = multiDisplay.prepareVideo(
                    720, 1280, 30, 2_500_000, 0, metrics.densityDpi);
            boolean audioReady;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                prepareMicrophoneMixer(multiDisplay);
                audioReady = multiDisplay.prepareInternalAudio(
                        128_000, AUDIO_SAMPLE_RATE, true);
            } else {
                audioReady = multiDisplay.prepareAudio(
                        128_000, AUDIO_SAMPLE_RATE, true, true, true);
            }
            if (!videoReady || !audioReady) {
                notifyStreamStatus("encoder_initialization_failed");
                stopStream(false);
                return;
            }

            for (int i = 0; i < targetCount; i++) {
                multiDisplay.startStream(MultiType.RTMP, i, targets.getString(i));
            }
            notifyStreamStatus("connecting");
        } catch (JSONException | IllegalStateException | IllegalArgumentException error) {
            Log.e(TAG, "Failed to prepare live stream", error);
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
            int foregroundTypes = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                foregroundTypes |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            }
            startForeground(
                    NOTIFICATION_ID,
                    notification,
                    foregroundTypes);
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
        getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit()
                .putBoolean(KEY_BACKGROUNDED, true).apply();
        switchToStandbySource();
        backgroundTimerRunning = true;
        handler.removeCallbacks(timeoutRunnable);
        handler.postDelayed(timeoutRunnable, BACKGROUND_TIMEOUT_MS);
        notifyStreamStatus("background_timeout_started");
    }

    private void switchToStandbySource() {
        MultiDisplay activeDisplay = multiDisplay;
        stopStreams(activeDisplay);
        if (activeDisplay != null) activeDisplay.stopStream();
        multiDisplay = null;
        String standbyUri = getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                .getString(KEY_STANDBY_URI, "");
        if (standbyUri == null || standbyUri.trim().isEmpty()) {
            notifyStreamStatus("standby_unavailable");
            return;
        }

        try {
            standbyStream = new MultiFromFile(
                    this, null, null, connectCheckers, null, null, null);
            Uri uri = Uri.parse(standbyUri);
            if (!standbyStream.prepareVideo(this, uri, 2_500_000, 0)) {
                stopStandbyStream();
                notifyStreamStatus("standby_video_unavailable");
                return;
            }
            boolean audioReady;
            try {
                audioReady = standbyStream.prepareAudio(this, uri, 128_000);
            } catch (IOException error) {
                audioReady = false;
            }
            standbyStream.setLoopMode(true);
            for (int i = 0; i < targetCount; i++) {
                standbyStream.startStream(MultiType.RTMP, i, targetUrls[i]);
            }
            notifyStreamStatus(audioReady ? "standby_active" : "standby_active_without_audio");
        } catch (IOException | IllegalArgumentException | IllegalStateException
                 | SecurityException error) {
            stopStandbyStream();
            notifyStreamStatus("standby_video_unavailable");
        }
    }

    private void requestScreenCaptureRefresh() {
        if (waitingForProjectionConsent) return;
        waitingForProjectionConsent = true;
        if (multiDisplay != null) {
            stopStreams(multiDisplay);
            // Android requires a fresh consent token to create the next capture display.
            multiDisplay.stopStream();
            multiDisplay = null;
        }
        notifyStreamStatus("screen_capture_permission_required");
        MainActivity.requestScreenCaptureRefresh();
    }

    private void recreateDisplaySource(Intent intent) {
        if (!backgroundTimerRunning || !waitingForProjectionConsent) return;
        Intent resultData = getProjectionData(intent);
        if (resultData == null) {
            waitingForProjectionConsent = false;
            notifyStreamStatus("studio_restore_failed");
            return;
        }

        MultiDisplay replacement = null;
        try {
            replacement = new MultiDisplay(this, true, connectCheckers, null, null, null);
            replacement.setIntentResult(intent.getIntExtra(EXTRA_RESULT_CODE, 0), resultData);
            DisplayMetrics metrics = new DisplayMetrics();
            WindowManager windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
            windowManager.getDefaultDisplay().getMetrics(metrics);

            boolean videoReady = replacement.prepareVideo(
                    720, 1280, 30, 2_500_000, 0, metrics.densityDpi);
            boolean audioReady;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                prepareMicrophoneMixer(replacement);
                audioReady = replacement.prepareInternalAudio(
                        128_000, AUDIO_SAMPLE_RATE, true);
            } else {
                audioReady = replacement.prepareAudio(
                        128_000, AUDIO_SAMPLE_RATE, true, true, true);
            }
            if (!videoReady || !audioReady) {
                replacement.stopStream();
                stopMicrophoneMixer();
                waitingForProjectionConsent = false;
                notifyStreamStatus("studio_restore_failed");
                return;
            }

            stopStandbyStream();
            for (int i = 0; i < targetCount; i++) {
                replacement.startStream(MultiType.RTMP, i, targetUrls[i]);
            }
            multiDisplay = replacement;
            waitingForProjectionConsent = false;
            backgroundTimerRunning = false;
            getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit()
                    .putBoolean(KEY_BACKGROUNDED, false).apply();
            handler.removeCallbacks(timeoutRunnable);
            notifyStreamStatus("studio_restored");
        } catch (IllegalStateException | IllegalArgumentException | SecurityException error) {
            stopMicrophoneMixer();
            if (replacement != null) replacement.stopStream();
            waitingForProjectionConsent = false;
            notifyStreamStatus("studio_restore_failed");
        }
    }

    private void stopStreams(MultiDisplay display) {
        if (display == null) return;
        for (int i = 0; i < targetCount; i++) {
            display.stopStream(MultiType.RTMP, i);
        }
        stopMicrophoneMixer();
    }

    private void prepareMicrophoneMixer(MultiDisplay display) {
        int minBufferSize = AudioRecord.getMinBufferSize(
                AUDIO_SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT);
        if (minBufferSize <= 0) {
            throw new IllegalStateException("Unsupported microphone audio format");
        }
        AudioRecord recorder = new AudioRecord(
                MediaRecorder.AudioSource.MIC,
                AUDIO_SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                Math.max(minBufferSize, 8_192));
        if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
            recorder.release();
            throw new IllegalStateException("Microphone could not be initialized");
        }
        configureMicrophoneEffects(recorder);
        try {
            recorder.startRecording();
        } catch (IllegalStateException error) {
            recorder.release();
            releaseMicrophoneEffects();
            throw error;
        }
        microphoneMixerRecorder = recorder;
        microphoneReadErrorReported = false;
        display.setCustomAudioEffect(new CustomAudioEffect() {
            @Override
            public byte[] process(byte[] playbackPcm) {
                byte[] microphonePcm = new byte[playbackPcm.length / 2];
                int bytesRead = 0;
                int readError = 0;
                while (bytesRead < microphonePcm.length) {
                    int count = recorder.read(
                            microphonePcm, bytesRead, microphonePcm.length - bytesRead);
                    if (count <= 0) {
                        readError = count;
                        break;
                    }
                    bytesRead += count;
                }
                if (bytesRead == 0) {
                    if (!microphoneReadErrorReported) {
                        microphoneReadErrorReported = true;
                        Log.w(TAG, "Microphone PCM read failed: " + readError);
                    }
                }

                byte[] mixedPcm = new byte[playbackPcm.length];
                int availableSamples = bytesRead / 2;
                double playbackEnergy = 0;
                double microphoneEnergy = 0;
                int sampleCount = 0;
                for (int sample = 0; sample + 1 < playbackPcm.length; sample += 2) {
                    int frame = sample / 4;
                    short playback = (short) ((playbackPcm[sample] & 0xff)
                            | (playbackPcm[sample + 1] << 8));
                    short microphone = frame < availableSamples
                            ? (short) ((microphonePcm[frame * 2] & 0xff)
                                    | (microphonePcm[frame * 2 + 1] << 8))
                            : 0;
                    playbackEnergy += (double) playback * playback;
                    microphoneEnergy += (double) microphone * microphone;
                    int mixed = Math.round(playback * 0.75f + microphone * 1.35f);
                    short clipped = (short) Math.max(Short.MIN_VALUE,
                            Math.min(Short.MAX_VALUE, mixed));
                    mixedPcm[sample] = (byte) (clipped & 0xff);
                    mixedPcm[sample + 1] = (byte) ((clipped >> 8) & 0xff);
                    sampleCount++;
                }
                if (sampleCount > 0) {
                    dispatchAudioLevels(
                            Math.sqrt(playbackEnergy / sampleCount),
                            Math.sqrt(microphoneEnergy / sampleCount));
                }
                return mixedPcm;
            }
        });
    }

    private void dispatchAudioLevels(double playbackRms, double microphoneRms) {
        long now = SystemClock.elapsedRealtime();
        if (now - lastAudioLevelDispatchMs < 100) return;
        lastAudioLevelDispatchMs = now;
        JSONObject event = new JSONObject();
        try {
            event.put("type", "audio_level");
            event.put("playback", Math.min(1, playbackRms / 16_000));
            event.put("microphone", Math.min(1, microphoneRms / 16_000));
        } catch (JSONException error) {
            Log.w(TAG, "Could not create audio level event", error);
            return;
        }
        MainActivity.dispatchJsEvent(event.toString());
    }

    private void configureMicrophoneEffects(AudioRecord recorder) {
        if (AcousticEchoCanceler.isAvailable()) {
            try {
                microphoneEchoCanceler = AcousticEchoCanceler.create(recorder.getAudioSessionId());
                if (microphoneEchoCanceler != null
                        && microphoneEchoCanceler.setEnabled(true) != AudioEffect.SUCCESS) {
                    Log.w(TAG, "Could not enable microphone echo cancellation");
                }
            } catch (IllegalArgumentException error) {
                Log.w(TAG, "Microphone echo cancellation is unavailable", error);
            }
        }
        if (NoiseSuppressor.isAvailable()) {
            try {
                microphoneNoiseSuppressor = NoiseSuppressor.create(recorder.getAudioSessionId());
                if (microphoneNoiseSuppressor != null
                        && microphoneNoiseSuppressor.setEnabled(true) != AudioEffect.SUCCESS) {
                    Log.w(TAG, "Could not enable microphone noise suppression");
                }
            } catch (IllegalArgumentException error) {
                Log.w(TAG, "Microphone noise suppression is unavailable", error);
            }
        }
    }

    private void stopMicrophoneMixer() {
        AudioRecord recorder = microphoneMixerRecorder;
        microphoneMixerRecorder = null;
        if (recorder != null) {
            try {
                recorder.stop();
            } catch (IllegalStateException error) {
                Log.w(TAG, "Microphone recorder was already stopped", error);
            } finally {
                recorder.release();
            }
        }
        releaseMicrophoneEffects();
    }

    private void releaseMicrophoneEffects() {
        if (microphoneEchoCanceler != null) microphoneEchoCanceler.release();
        if (microphoneNoiseSuppressor != null) microphoneNoiseSuppressor.release();
        microphoneEchoCanceler = null;
        microphoneNoiseSuppressor = null;
    }

    private void stopStreams(MultiFromFile stream) {
        if (stream == null) return;
        for (int i = 0; i < targetCount; i++) {
            stream.stopStream(MultiType.RTMP, i);
        }
    }

    private void stopStandbyStream() {
        if (standbyStream != null) {
            MultiFromFile stream = standbyStream;
            standbyStream = null;
            stopStreams(stream);
            stream.stopStream();
        }
    }

    private void disconnectAfterTimeout() {
        if (!backgroundTimerRunning) return;
        getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit()
                .putBoolean(KEY_TIMEOUT_DISCONNECTED, true).apply();
        postTimeoutNotification();
        stopStream(true);
    }

    private boolean isSessionActive() {
        return getSharedPreferences(PREFERENCES, MODE_PRIVATE).getBoolean(KEY_ACTIVE, false);
    }

    private boolean isSessionBackgrounded() {
        return getSharedPreferences(PREFERENCES, MODE_PRIVATE)
                .getBoolean(KEY_BACKGROUNDED, false);
    }

    private boolean restoreTargetState() {
        try {
            JSONArray targets = AndroidStreamBridge.parseTargets(
                    getSharedPreferences(PREFERENCES, MODE_PRIVATE).getString(KEY_TARGETS, "[]"));
            if (targets.length() == 0) return false;
            targetCount = targets.length();
            targetUrls = new String[targetCount];
            connectCheckers = new ConnectChecker[targetCount];
            for (int i = 0; i < targetCount; i++) {
                targetUrls[i] = targets.getString(i);
                connectCheckers[i] = createConnectChecker(i);
            }
            return true;
        } catch (JSONException error) {
            Log.e(TAG, "Saved stream targets could not be restored", error);
            return false;
        }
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
        waitingForProjectionConsent = false;
        stopStandbyStream();
        stopStreams(multiDisplay);
        if (multiDisplay != null) multiDisplay.stopStream();
        stopMicrophoneMixer();
        multiDisplay = null;
        getSharedPreferences(PREFERENCES, MODE_PRIVATE).edit()
                .putBoolean(KEY_ACTIVE, false)
                .putBoolean(KEY_BACKGROUNDED, false).apply();
        notifyStreamStatus(fromTimeout ? "disconnected_by_timeout" : "stopped");
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        handler.removeCallbacks(timeoutRunnable);
        stopStandbyStream();
        stopStreams(multiDisplay);
        if (multiDisplay != null) multiDisplay.stopStream();
        stopMicrophoneMixer();
        multiDisplay = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

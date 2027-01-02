package id.aistudio.livestreamer;

import android.Manifest;
import android.app.AlertDialog;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.projection.MediaProjectionManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    private static MainActivity currentActivity;
    private ActivityResultLauncher<Intent> screenCaptureLauncher;
    private ActivityResultLauncher<String[]> standbyVideoLauncher;
    private ActivityResultLauncher<String> audioPermissionLauncher;
    private String pendingTargets = "[]";
    private boolean refreshingScreenCapture;
    private boolean timeoutDialogShown;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        currentActivity = this;
        screenCaptureLauncher = registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(),
                result -> {
                    if (refreshingScreenCapture) {
                        refreshingScreenCapture = false;
                        if (result.getResultCode() != RESULT_OK || result.getData() == null) {
                            startService(new Intent(this, StreamService.class)
                                    .setAction(StreamService.ACTION_RECAPTURE));
                            dispatchJsEvent("{\"type\":\"stream_status\",\"status\":\"screen_capture_permission_denied\"}");
                            return;
                        }
                        Intent refreshService = new Intent(this, StreamService.class)
                                .setAction(StreamService.ACTION_RECAPTURE)
                                .putExtra(StreamService.EXTRA_RESULT_CODE, result.getResultCode())
                                .putExtra(StreamService.EXTRA_RESULT_DATA, result.getData());
                        ContextCompat.startForegroundService(this, refreshService);
                        return;
                    }
                    if (result.getResultCode() != RESULT_OK || result.getData() == null) {
                        dispatchJsEvent("{\"type\":\"stream_status\",\"status\":\"permission_denied\"}");
                        return;
                    }
                    Intent service = new Intent(this, StreamService.class)
                            .setAction(StreamService.ACTION_START)
                            .putExtra(StreamService.EXTRA_TARGETS, pendingTargets)
                            .putExtra(StreamService.EXTRA_RESULT_CODE, result.getResultCode())
                            .putExtra(StreamService.EXTRA_RESULT_DATA, result.getData());
                    ContextCompat.startForegroundService(this, service);
                });
        audioPermissionLauncher = registerForActivityResult(
                new ActivityResultContracts.RequestPermission(),
                granted -> {
                    if (granted) launchScreenCapture();
                    else dispatchJsEvent("{\"type\":\"stream_status\",\"status\":\"audio_permission_denied\"}");
                });
        standbyVideoLauncher = registerForActivityResult(
                new ActivityResultContracts.OpenDocument(),
                this::saveStandbyVideoUri);

        WebView webView = getBridge().getWebView();
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        webView.addJavascriptInterface(new AndroidStreamBridge(this), "AndroidStreamBridge");
        requestNotificationPermission();
    }

    void requestScreenCapture(String jsonTargets) {
        try {
            JSONArray targets = AndroidStreamBridge.parseTargets(jsonTargets);
            if (targets.length() == 0) {
                dispatchJsEvent("{\"type\":\"stream_status\",\"status\":\"no_valid_targets\"}");
                return;
            }
            pendingTargets = targets.toString();
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED) {
                audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO);
            } else {
                launchScreenCapture();
            }
        } catch (JSONException error) {
            dispatchJsEvent("{\"type\":\"stream_status\",\"status\":\"invalid_targets\"}");
        }
    }

    private void launchScreenCapture() {
        MediaProjectionManager manager =
                (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        screenCaptureLauncher.launch(manager.createScreenCaptureIntent());
    }

    void pickStandbyVideo() {
        standbyVideoLauncher.launch(new String[]{"video/*"});
    }

    private void saveStandbyVideoUri(Uri uri) {
        if (uri == null) return;
        try {
            getContentResolver().takePersistableUriPermission(
                    uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (SecurityException ignored) {
            // Some document providers grant a temporary URI instead of a persistable grant.
        }
        getSharedPreferences(StreamService.PREFERENCES, MODE_PRIVATE)
                .edit().putString(StreamService.KEY_STANDBY_URI, uri.toString()).apply();
        JSONObject event = new JSONObject();
        try {
            event.put("type", "standby_video_selected");
            event.put("uri", uri.toString());
        } catch (JSONException ignored) {
            return;
        }
        dispatchJsEvent(event.toString());
    }

    @Override
    public void onUserLeaveHint() {
        super.onUserLeaveHint();
        notifyStreamServiceBackgrounded();
    }

    @Override
    public void onStop() {
        super.onStop();
        notifyStreamServiceBackgrounded();
    }

    private void notifyStreamServiceBackgrounded() {
        startService(new Intent(this, StreamService.class).setAction(StreamService.ACTION_BACKGROUND));
    }

    static void requestScreenCaptureRefresh() {
        MainActivity activity = currentActivity;
        if (activity == null || activity.isFinishing() || activity.refreshingScreenCapture) return;
        activity.runOnUiThread(activity::launchScreenCaptureRefresh);
    }

    private void launchScreenCaptureRefresh() {
        if (refreshingScreenCapture) return;
        refreshingScreenCapture = true;
        MediaProjectionManager manager =
                (MediaProjectionManager) getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        screenCaptureLauncher.launch(manager.createScreenCaptureIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        if (currentActivity != this) currentActivity = this;
        dispatchJsEvent("{\"type\":\"app_state\",\"state\":\"active\"}");
        startService(new Intent(this, StreamService.class).setAction(StreamService.ACTION_RESUME));
        showTimeoutDialogIfNeeded();
    }

    @Override
    protected void onPause() {
        super.onPause();
        dispatchJsEvent("{\"type\":\"app_state\",\"state\":\"backgrounding\"}");
    }

    @Override
    protected void onDestroy() {
        if (currentActivity == this) currentActivity = null;
        super.onDestroy();
    }

    private void showTimeoutDialogIfNeeded() {
        if (timeoutDialogShown || isFinishing()) return;
        boolean disconnected = getSharedPreferences(StreamService.PREFERENCES, MODE_PRIVATE)
                .getBoolean(StreamService.KEY_TIMEOUT_DISCONNECTED, false);
        if (!disconnected) return;
        timeoutDialogShown = true;
        new AlertDialog.Builder(this)
                .setTitle("Siaran terputus")
                .setMessage("Siaran terputus karena aplikasi ditinggal lebih dari 3 menit.")
                .setCancelable(false)
                .setPositiveButton("Lanjutkan Live", (dialog, which) -> {
                    timeoutDialogShown = false;
                    getSharedPreferences(StreamService.PREFERENCES, MODE_PRIVATE)
                            .edit().putBoolean(StreamService.KEY_TIMEOUT_DISCONNECTED, false).apply();
                    String targets = getSharedPreferences(StreamService.PREFERENCES, MODE_PRIVATE)
                            .getString(StreamService.KEY_TARGETS, "[]");
                    requestScreenCapture(targets);
                })
                .setNegativeButton("Batal", (dialog, which) -> {
                    getSharedPreferences(StreamService.PREFERENCES, MODE_PRIVATE)
                            .edit().putBoolean(StreamService.KEY_TIMEOUT_DISCONNECTED, false).apply();
                    dispatchJsEvent("{\"type\":\"timeout_cancelled\"}");
                    timeoutDialogShown = false;
                })
                .show();
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), granted -> {})
                    .launch(Manifest.permission.POST_NOTIFICATIONS);
        }
    }

    static void dispatchJsEvent(String jsonEvent) {
        MainActivity activity = currentActivity;
        if (activity == null || activity.isFinishing()) return;
        activity.runOnUiThread(() -> {
            WebView webView = activity.getBridge().getWebView();
            String safeJson = JSONObject.quote(jsonEvent);
            webView.evaluateJavascript(
                    "window.onNativeStreamEvent && window.onNativeStreamEvent(JSON.parse(" + safeJson + "))",
                    null);
            webView.evaluateJavascript(
                    "window.onLiveEventReceived && window.onLiveEventReceived(JSON.parse(" + safeJson + "))",
                    null);
        });
    }
}

package id.aistudio.livestreamer;

import android.content.Context;
import android.content.Intent;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;

public final class AndroidStreamBridge {
    private final MainActivity activity;

    AndroidStreamBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void startMultistream(String jsonTargets) {
        activity.requestScreenCapture(jsonTargets);
    }

    @JavascriptInterface
    public void stopMultistream() {
        Context context = activity.getApplicationContext();
        context.startService(new Intent(context, StreamService.class).setAction(StreamService.ACTION_STOP));
    }

    @JavascriptInterface
    public void resumeLastLiveSession() {
        Context context = activity.getApplicationContext();
        context.startService(new Intent(context, StreamService.class)
                .setAction(StreamService.ACTION_RESUME_STUDIO));
    }

    @JavascriptInterface
    public void setStandbyVideo(String videoUri) {
        if (videoUri == null || videoUri.trim().isEmpty()) return;
        activity.getSharedPreferences(StreamService.PREFERENCES, Context.MODE_PRIVATE)
                .edit().putString(StreamService.KEY_STANDBY_URI, videoUri.trim()).apply();
    }

    @JavascriptInterface
    public void pickStandbyVideo() {
        activity.pickStandbyVideo();
    }

    @JavascriptInterface
    public void connectChatListeners(String tiktokUser, String ytVideoId) {
        Intent service = new Intent(activity, LiveChatListenerService.class)
                .setAction(LiveChatListenerService.ACTION_CONNECT)
                .putExtra(LiveChatListenerService.EXTRA_TIKTOK_USER, tiktokUser)
                .putExtra(LiveChatListenerService.EXTRA_YOUTUBE_ID, ytVideoId);
        activity.startService(service);
    }

    @JavascriptInterface
    public void disconnectChatListeners() {
        activity.startService(new Intent(activity, LiveChatListenerService.class)
                .setAction(LiveChatListenerService.ACTION_DISCONNECT));
    }

    static JSONArray parseTargets(String jsonTargets) throws JSONException {
        JSONArray parsed = new JSONArray(jsonTargets);
        JSONArray targets = new JSONArray();
        for (int i = 0; i < parsed.length() && targets.length() < 4; i++) {
            String target = parsed.optString(i, "").trim();
            if (target.startsWith("rtmp://") || target.startsWith("rtmps://")) {
                targets.put(target);
            }
        }
        return targets;
    }
}

package id.aistudio.livestreamer;

import android.app.Service;
import android.content.Intent;
import android.os.IBinder;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Iterator;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

public class LiveChatListenerService extends Service {
    public static final String ACTION_CONNECT = "id.aistudio.livestreamer.chat.CONNECT";
    public static final String ACTION_DISCONNECT = "id.aistudio.livestreamer.chat.DISCONNECT";
    public static final String EXTRA_TIKTOK_USER = "tiktokUser";
    public static final String EXTRA_YOUTUBE_ID = "youtubeVideoId";
    private static final String TAG = "LiveChatListener";
    private static final MediaType JSON = MediaType.get("application/json; charset=utf-8");
    private final OkHttpClient client = new OkHttpClient.Builder()
            .callTimeout(15, TimeUnit.SECONDS)
            .build();
    private final ScheduledExecutorService executor = Executors.newSingleThreadScheduledExecutor();
    private WebSocket tiktokSocket;
    private String youtubeId;
    private String youtubeContinuation;
    private String youtubeApiKey;
    private String youtubeClientVersion;
    private boolean running;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_DISCONNECT.equals(action)) {
            disconnect();
            stopSelf();
        } else if (ACTION_CONNECT.equals(action)) {
            disconnect();
            running = true;
            String username = intent.getStringExtra(EXTRA_TIKTOK_USER);
            youtubeId = normalizeYoutubeId(intent.getStringExtra(EXTRA_YOUTUBE_ID));
            if (username != null && !username.trim().isEmpty()) {
                executor.execute(() -> connectTikTok(username.trim()));
            }
            if (!youtubeId.isEmpty()) {
                executor.execute(this::initializeYoutubeChat);
            }
        }
        return START_NOT_STICKY;
    }

    private void connectTikTok(String username) {
        String handle = username.startsWith("@") ? username.substring(1) : username;
        try {
            Request request = new Request.Builder()
                    .url("https://www.tiktok.com/@" + handle + "/live")
                    .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36")
                    .build();
            try (Response response = client.newCall(request).execute()) {
                if (!response.isSuccessful() || response.body() == null) {
                    emitStatus("tiktok", "room_lookup_failed");
                    return;
                }
                String html = response.body().string();
                Matcher matcher = Pattern.compile(
                        "(?:roomId|room_id|roomID)\\\\?\"?\\s*[:=]\\s*\\\\?\"?(\\d{6,})")
                        .matcher(html);
                if (!matcher.find()) {
                    emitStatus("tiktok", "live_room_not_found");
                    return;
                }
                connectTikTokWebSocket(matcher.group(1));
            }
        } catch (IOException error) {
            Log.w(TAG, "TikTok room lookup failed", error);
            emitStatus("tiktok", "network_error");
        }
    }

    private void connectTikTokWebSocket(String roomId) {
        String url = "wss://webcast.tiktok.com/webcast/im/fetch/?aid=1988&app_name=tiktok_web"
                + "&browser_language=id-ID&browser_platform=Android&browser_name=Chrome"
                + "&device_platform=web&room_id=" + roomId + "&identity=audience";
        Request request = new Request.Builder()
                .url(url)
                .header("Origin", "https://www.tiktok.com")
                .header("User-Agent", "Mozilla/5.0")
                .build();
        tiktokSocket = client.newWebSocket(request, new WebSocketListener() {
            @Override
            public void onOpen(WebSocket webSocket, Response response) {
                emitStatus("tiktok", "connected");
            }

            @Override
            public void onMessage(WebSocket webSocket, String text) {
                handleTikTokJson(text);
            }

            @Override
            public void onMessage(WebSocket webSocket, ByteString bytes) {
                handleTikTokBinary(webSocket, bytes.toByteArray());
            }

            @Override
            public void onFailure(WebSocket webSocket, Throwable error, Response response) {
                Log.w(TAG, "TikTok live socket failed", error);
                emitStatus("tiktok", "socket_protocol_unavailable");
            }
        });
    }

    private void handleTikTokJson(String text) {
        try {
            JSONObject raw = new JSONObject(text);
            JSONArray events = raw.optJSONArray("events");
            if (events == null) events = new JSONArray().put(raw);
            for (int i = 0; i < events.length(); i++) {
                JSONObject item = events.optJSONObject(i);
                if (item != null) emitEvent(item);
            }
        } catch (JSONException ignored) {
            Log.w(TAG, "Unrecognized TikTok text frame");
        }
    }

    private void handleTikTokBinary(WebSocket webSocket, byte[] bytes) {
        try {
            TikTokWebcastDecoder.DecodedFrame decoded = TikTokWebcastDecoder.decode(bytes);
            if (decoded.ack != null) webSocket.send(ByteString.of(decoded.ack));
            for (TikTokWebcastDecoder.Event event : decoded.events) {
                JSONObject json = new JSONObject()
                        .put("type", event.type)
                        .put("source", "tiktok")
                        .put("user", event.user);
                if ("chat".equals(event.type)) {
                    json.put("comment", event.comment);
                } else if ("gift".equals(event.type)) {
                    json.put("giftName", event.giftName)
                            .put("repeatCount", event.repeatCount);
                } else if ("like".equals(event.type)) {
                    json.put("count", event.count);
                }
                emitEvent(json);
            }
        } catch (IOException | JSONException error) {
            Log.w(TAG, "TikTok binary frame could not be decoded", error);
        }
    }

    private void initializeYoutubeChat() {
        try {
            Request watchRequest = new Request.Builder()
                    .url("https://www.youtube.com/watch?v=" + youtubeId)
                    .header("User-Agent", "Mozilla/5.0")
                    .header("Accept-Language", "id-ID,id;q=0.9,en;q=0.8")
                    .build();
            try (Response response = client.newCall(watchRequest).execute()) {
                if (!response.isSuccessful() || response.body() == null) {
                    emitStatus("youtube", "video_lookup_failed");
                    return;
                }
                String html = response.body().string();
                youtubeApiKey = match(html, "\"INNERTUBE_API_KEY\"\\s*:\\s*\"([^\"]+)\"");
                youtubeClientVersion = match(html, "\"INNERTUBE_CONTEXT_CLIENT_VERSION\"\\s*:\\s*\"([^\"]+)\"");
                String initialData = extractAssignedJson(html, "ytInitialData");
                if (youtubeApiKey.isEmpty() || initialData.isEmpty()) {
                    emitStatus("youtube", "live_chat_unavailable");
                    return;
                }
                JSONObject data = new JSONObject(initialData);
                youtubeContinuation = findContinuation(data);
                if (youtubeContinuation.isEmpty()) {
                    emitStatus("youtube", "live_chat_unavailable");
                    return;
                }
                pollYoutubeChat();
            }
        } catch (IOException | JSONException error) {
            Log.w(TAG, "YouTube live chat initialization failed", error);
            emitStatus("youtube", "network_or_parse_error");
        }
    }

    private void pollYoutubeChat() {
        if (!running || youtubeContinuation.isEmpty()) return;
        try {
            JSONObject payload = new JSONObject()
                    .put("context", new JSONObject().put("client",
                            new JSONObject().put("clientName", "WEB")
                                    .put("clientVersion", youtubeClientVersion.isEmpty()
                                            ? "2.20241203.01.00" : youtubeClientVersion)))
                    .put("continuation", youtubeContinuation);
            Request request = new Request.Builder()
                    .url("https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?key=" + youtubeApiKey)
                    .header("Origin", "https://www.youtube.com")
                    .header("Referer", "https://www.youtube.com/watch?v=" + youtubeId)
                    .post(RequestBody.create(payload.toString(), JSON))
                    .build();
            try (Response response = client.newCall(request).execute()) {
                if (!response.isSuccessful() || response.body() == null) {
                    emitStatus("youtube", "poll_failed");
                    scheduleYoutubePoll(5_000L);
                    return;
                }
                JSONObject data = new JSONObject(response.body().string());
                JSONArray actions = findActions(data);
                for (int i = 0; i < actions.length(); i++) {
                    JSONObject action = actions.optJSONObject(i);
                    if (action != null) parseYoutubeAction(action);
                }
                String continuation = findContinuation(data);
                if (!continuation.isEmpty()) youtubeContinuation = continuation;
                scheduleYoutubePoll(2_000L);
            }
        } catch (IOException | JSONException error) {
            Log.w(TAG, "YouTube live chat polling failed", error);
            scheduleYoutubePoll(5_000L);
        }
    }

    private void parseYoutubeAction(JSONObject action) throws JSONException {
        JSONObject item = action.optJSONObject("addChatItemAction");
        JSONObject chat = item == null ? null : item.optJSONObject("item");
        if (chat == null) {
            JSONObject ticker = action.optJSONObject("addLiveChatTickerItemAction");
            chat = ticker == null ? null : ticker.optJSONObject("item");
        }
        if (chat == null) {
            JSONObject replay = action.optJSONObject("replayChatItemAction");
            JSONArray nestedActions = replay == null ? null : replay.optJSONArray("actions");
            if (nestedActions != null) {
                for (int i = 0; i < nestedActions.length(); i++) {
                    JSONObject nested = nestedActions.optJSONObject(i);
                    if (nested != null) parseYoutubeAction(nested);
                }
            }
            return;
        }

        JSONObject renderer = findRenderer(chat, "liveChatTextMessageRenderer");
        String eventType = "chat";
        if (renderer == null) {
            renderer = findRenderer(chat, "liveChatPaidMessageRenderer");
            if (renderer == null) renderer = findRenderer(chat, "liveChatPaidStickerRenderer");
            if (renderer == null) renderer = findRenderer(chat, "liveChatTickerPaidMessageItemRenderer");
            if (renderer == null) renderer = findRenderer(chat, "liveChatTickerPaidStickerItemRenderer");
            eventType = "gift";
        }
        if (renderer == null) return;
        JSONObject author = renderer.optJSONObject("authorName");
        String user = author == null ? "YouTube viewer" : readText(author);
        JSONObject message = renderer.optJSONObject("message");
        JSONObject event = new JSONObject()
                .put("type", eventType)
                .put("source", "youtube")
                .put("user", user);
        if ("chat".equals(eventType)) {
            event.put("comment", message == null ? "" : readText(message));
        } else {
            JSONObject amount = renderer.optJSONObject("purchaseAmountText");
            if (amount == null) amount = renderer.optJSONObject("headerSubtext");
            String giftName = amount == null ? "Super Chat" : readText(amount);
            event.put("giftName", giftName.isEmpty() ? "Super Chat" : giftName);
            event.put("repeatCount", 1);
            if (message != null) event.put("comment", readText(message));
        }
        emitEvent(event);
    }

    private JSONObject findRenderer(Object value, String rendererName) {
        if (value instanceof JSONObject) {
            JSONObject object = (JSONObject) value;
            JSONObject renderer = object.optJSONObject(rendererName);
            if (renderer != null) return renderer;
            Iterator<String> keys = object.keys();
            while (keys.hasNext()) {
                JSONObject found = findRenderer(object.opt(keys.next()), rendererName);
                if (found != null) return found;
            }
        } else if (value instanceof JSONArray) {
            JSONArray array = (JSONArray) value;
            for (int i = 0; i < array.length(); i++) {
                JSONObject found = findRenderer(array.opt(i), rendererName);
                if (found != null) return found;
            }
        }
        return null;
    }

    private JSONArray findActions(JSONObject value) {
        JSONArray out = new JSONArray();
        collectKey(value, "actions", out);
        return out;
    }

    private void collectKey(Object value, String key, JSONArray result) {
        if (value instanceof JSONObject) {
            JSONObject object = (JSONObject) value;
            JSONArray found = object.optJSONArray(key);
            if (found != null && result.length() == 0) {
                for (int i = 0; i < found.length(); i++) result.put(found.opt(i));
                return;
            }
            Iterator<String> keys = object.keys();
            while (keys.hasNext()) {
                String child = keys.next();
                collectKey(object.opt(child), key, result);
            }
        } else if (value instanceof JSONArray) {
            JSONArray array = (JSONArray) value;
            for (int i = 0; i < array.length(); i++) collectKey(array.opt(i), key, result);
        }
    }

    private String findContinuation(Object value) {
        if (value instanceof JSONObject) {
            JSONObject object = (JSONObject) value;
            JSONObject command = object.optJSONObject("timedContinuationData");
            if (command != null && !command.optString("continuation").isEmpty()) {
                return command.optString("continuation");
            }
            command = object.optJSONObject("invalidationContinuationData");
            if (command != null && !command.optString("continuation").isEmpty()) {
                return command.optString("continuation");
            }
            command = object.optJSONObject("reloadContinuationData");
            if (command != null && !command.optString("continuation").isEmpty()) {
                return command.optString("continuation");
            }
            command = object.optJSONObject("liveChatReplayContinuationData");
            if (command != null && !command.optString("continuation").isEmpty()) {
                return command.optString("continuation");
            }
            Iterator<String> keys = object.keys();
            while (keys.hasNext()) {
                String child = keys.next();
                String found = findContinuation(object.opt(child));
                if (!found.isEmpty()) return found;
            }
        } else if (value instanceof JSONArray) {
            JSONArray array = (JSONArray) value;
            for (int i = 0; i < array.length(); i++) {
                String found = findContinuation(array.opt(i));
                if (!found.isEmpty()) return found;
            }
        }
        return "";
    }

    private String readText(JSONObject value) {
        if (value.has("simpleText")) return value.optString("simpleText");
        JSONArray runs = value.optJSONArray("runs");
        if (runs == null) return "";
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < runs.length(); i++) {
            JSONObject run = runs.optJSONObject(i);
            if (run != null) text.append(run.optString("text"));
        }
        return text.toString();
    }

    private String match(String input, String expression) {
        Matcher matcher = Pattern.compile(expression, Pattern.DOTALL).matcher(input);
        return matcher.find() ? matcher.group(1) : "";
    }

    private String extractAssignedJson(String input, String variableName) {
        Matcher matcher = Pattern.compile("\\b" + Pattern.quote(variableName)
                + "\\s*=\\s*").matcher(input);
        if (!matcher.find()) return "";
        int start = input.indexOf('{', matcher.end());
        if (start < 0) return "";
        int depth = 0;
        boolean inString = false;
        boolean escaped = false;
        for (int i = start; i < input.length(); i++) {
            char current = input.charAt(i);
            if (inString) {
                if (escaped) escaped = false;
                else if (current == '\\') escaped = true;
                else if (current == '"') inString = false;
                continue;
            }
            if (current == '"') inString = true;
            else if (current == '{') depth++;
            else if (current == '}' && --depth == 0) return input.substring(start, i + 1);
        }
        return "";
    }

    private String normalizeYoutubeId(String input) {
        if (input == null) return "";
        String value = input.trim();
        Matcher matcher = Pattern.compile("(?:v=|youtu\\.be/|live/)([A-Za-z0-9_-]{11})").matcher(value);
        if (matcher.find()) return matcher.group(1);
        return value.matches("[A-Za-z0-9_-]{11}") ? value : "";
    }

    private void scheduleYoutubePoll(long delayMs) {
        if (running) executor.schedule(this::pollYoutubeChat, delayMs, TimeUnit.MILLISECONDS);
    }

    private void emitEvent(JSONObject event) {
        MainActivity.dispatchJsEvent(event.toString());
    }

    private void emitStatus(String source, String status) {
        JSONObject event = new JSONObject();
        try {
            event.put("type", "chat_status");
            event.put("source", source);
            event.put("status", status);
        } catch (JSONException ignored) {
            return;
        }
        emitEvent(event);
    }

    private void disconnect() {
        running = false;
        if (tiktokSocket != null) {
            tiktokSocket.close(1000, "Listener stopped");
            tiktokSocket = null;
        }
        youtubeContinuation = "";
    }

    @Override
    public void onDestroy() {
        disconnect();
        executor.shutdownNow();
        client.dispatcher().cancelAll();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}

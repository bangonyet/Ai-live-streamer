# Ai-live-streamer

## Android APK

The Android wrapper uses Capacitor 6 and stages the existing root-level web files into the ignored `www/` directory, leaving the original web app untouched.

```sh
npm ci
npm run stage:web
npx cap sync android
cd android
./gradlew assembleDebug
```

GitHub Actions runs this build on pushes to `main` and uploads `app-debug.apk` as the `ai-live-streamer-debug-apk` artifact.

The Android screen streamer uses RootEncoder `MultiDisplay` to encode one portrait 720x1280 H.264/AAC stream and fan it out to up to four RTMP/RTMPS targets. The native listener parses YouTube live-chat continuations and TikTok Webcast protobuf frames (comments, gifts, likes, and member/join events). These public platform endpoints are undocumented and can change; YouTube's public live-chat continuation does not expose a reliable per-viewer like event.

TikTok listener events can appear in the studio as comments or event notifications, but they are read-only display events and are not posted back as chat messages. TikTok's Webcast listener relies on an undocumented endpoint, so availability depends on the live room and platform protocol and is not guaranteed. Transparent PNG/WebP avatar files preserve their alpha channel; JPEG backgrounds cannot be made truly transparent by the studio.

On Android, the selected standby video replaces screen capture when the app moves to the background. Returning to the app shows **Lanjutkan Sesi Live Terakhir** and requires a fresh MediaProjection consent before restoring the studio capture. Switching between the standby file player and screen capture uses separate RootEncoder sources, so the RTMP publisher may reconnect during this transition; uninterrupted RTMP session continuity is not guaranteed. If no standby video is available, the screen source is stopped to avoid exposing other apps. Active target URLs, standby URI, studio selection, and song queue are stored on-device; RTMP URLs may contain private stream keys, so protect device access and clear saved settings when no longer needed.
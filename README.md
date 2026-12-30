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

The Android screen streamer uses RootEncoder `MultiDisplay` to encode one portrait 720x1280 H.264/AAC stream and fan it out to up to four RTMP/RTMPS targets. YouTube chat uses the public web live-chat continuation endpoint. TikTok's current Webcast socket sends protobuf frames; the native listener currently reports that event decoding is unavailable instead of claiming chat/gift/join/like events work. The standby URI is persisted, but it is not yet substituted into the MediaProjection video source when the app is backgrounded; the stream can therefore expose the device screen in the background. Do not rely on background streaming for privacy until standby-source switching is implemented.
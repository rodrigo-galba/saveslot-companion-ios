# SaveSlot Companion (iOS)

Native **Capacitor (iOS)** mobile client focused exclusively on active **Gaming Sessions** in SaveSlot, connecting to your own SaveSlot server over HTTPS.

## Features (v1)
- **Always-on screen (`KeepAwake`):** prevents the iPhone from locking during an active session and audio playback.
- **Native microphone (`VoiceRecorder` / `AVAudioSession`):** reliable voice capture without Safari audio dropouts after screen sleep.
- **One-handed Push-to-Talk:** large thumb button with haptic feedback (`Haptics`) plus a quick stop button to interrupt speech.
- **Automatic Piper TTS playback** with voice and speed controls.
- **Full session lifecycle:** resume active session, start a new session (with Guided Mode and time goal), live timer, pause/resume, recent chat history, and session wrap-up with an AI summary saved to your timeline.

## Security & Privacy
This repository contains **only the thin mobile client**:
- No server URLs, credentials, tokens, or personal game data are stored in the source code or build artifacts.
- On first launch, you enter your own SaveSlot server URL and sign in normally.

## Building the `.ipa` on GitHub Actions (no Mac required)
1. Open the **Actions → Build iOS Companion (.ipa) → Run workflow** tab (or push an `ios-v*` tag such as `ios-v0.1.0`).
2. The `macos-latest` runner compiles the project with Xcode and produces `SaveSlot-Companion-iOS-unsigned.ipa` along with its `SHA-1` checksum.

## Installing on iPhone (without an Apple Developer account)
- **SideStore (recommended):** install the `.ipa` directly on your iPhone and refresh the 7-day signature over Wi-Fi.
- **Sideloadly:** install the `.ipa` over USB using a free Apple ID.

## License
All rights reserved. See [LICENSE](LICENSE) for details.

# Windows media import

Desktop media uploads store the selected audio or video file in local storage and attach it to a topic with an empty transcript. Speech-to-text is deferred for desktop v1. The website continues to request its existing transcription service.

```mermaid
flowchart TD
  F[Select media file] --> T[Create topic]
  T --> U[Upload file through the active profile]
  U --> P{Desktop profile}
  P -->|Yes| E[Use empty transcript]
  P -->|No| S[Request website transcription]
  E --> R[Attach media resource to topic]
  S --> R
```

The local input-set service stores the media upload reference and supports empty transcript content. Packaged playback and recovery from interrupted imports still require verification.

## Microphone permission

Electron prompts for microphone access when the main app frame requests audio from the local UI origin. The prompt follows the current English or Vietnamese page. Closing or navigating away from the requesting page denies the pending request. Camera, screen capture, subframes, other origins, and other permission types remain denied. [Electron permission request details](https://www.electronjs.org/docs/latest/api/structures/media-access-permission-request)

```mermaid
flowchart TD
  R[Recording requests microphone] --> C{Local main frame and audio only}
  C -->|Yes| P[Ask the user]
  P -->|Allow and page unchanged| A[Grant microphone access]
  P -->|Deny or page changed| D[Deny request]
  C -->|No| D
```

An instrumented packaged Electron probe used a simulated microphone and accepted the prompt. Audio access returned one track and a camera request was denied, on fresh and restarted profiles. The fixture substituted the dialog answer and did not exercise an actual device or the recording controls. The current recorder labels the browser's recording as MP3 without validating its actual encoding. Correct the desktop recording format and verify capture, save, restart, and playback before treating recording as complete.

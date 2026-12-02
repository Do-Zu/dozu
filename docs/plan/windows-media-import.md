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

An instrumented packaged Electron probe used a simulated microphone and accepted the prompt. Audio access returned one track and a camera request was denied, on fresh and restarted profiles. The fixture substituted the dialog answer and did not exercise an actual device or the recording controls.

Desktop recording now requests `audio/webm`, writes a `.webm` file, and allows that format through desktop audio validation. Desktop upload also accepts the existing audio and video formats in the media picker. The website retains its existing recording and upload configuration. A separate Electron probe recorded 800 ms from a simulated microphone on fresh and restarted profiles. Both blobs used the WebM MIME type and began with the WebM container signature. This probe exercised Chromium's recorder directly. End-to-end capture through the application controls, upload, restart, and playback still need verification with a real microphone and the rebuilt application.

An assembled Windows package containing the updated API and web build passed an instrumented renderer probe on fresh and restarted profiles. Each run recorded one second from a simulated microphone, created a topic, uploaded the WebM file, attached it with an empty transcript, and read its local resource metadata. The downloaded bytes matched the recording, and Chromium's audio element reached `canplay` for the returned WebM blob. This tested the API sequence directly from the renderer. It did not operate the application's recording controls, verify a recording created before restart after the restart, or use an actual microphone.

A subsequent packaged-renderer probe used the application's Media, Record, Record Audio, and Submit controls with a simulated microphone and an automatically accepted permission prompt. On fresh and restarted launches, each recording created a topic and returned a local `audio/webm` resource whose downloaded bytes had a WebM container header. The fixture verified the database cluster and provider key persisted between launches. The fixture closed the app after its checks, before embedding was ready on one run, so it does not establish embedding readiness.

The original test profile was restored for two additional launches. Both retrieved the first recording by its original topic and file ID, read all 12,652 bytes with the expected WebM header, and reached Chromium audio `canplay`. This verifies retrieval and decoding readiness across restart using a simulated recording. Actual microphone capture and audible playback remain unverified. The Windows setup built from `a41f2ac` packages these changes; the extracted setup payload passed path, size, and SHA-256 checks for all 63,886 files.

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

The local input-set service stores the media upload reference and supports empty transcript content. Packaged playback, recovery from interrupted imports, and microphone recording still require verification. The Electron host currently denies microphone permission, so recording remains a separate implementation gap.

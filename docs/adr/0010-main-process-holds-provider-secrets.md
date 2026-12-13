# The main process holds Provider secrets and the Local Service asks for them

Provider secrets (API keys now, sign-in tokens in #80 and #81) are encrypted with Electron `safeStorage` and stored in `<dataDir>/provider-secrets.json`. Only the Desktop App's main process encrypts, decrypts and writes that file. The Local Service never receives a secret at launch or in its environment: when it needs one it asks the main process over the `utilityProcess` `parentPort` channel and keeps the answer in memory only. It stores no secret in the database; the database holds only the connection's address, label and chosen model. The renderer never reads a secret back; it only types one into a form, and the Local Service API never returns one.

## Considered Options

- Main decrypts every secret at launch and pushes it to the Local Service (environment or `postMessage`): simpler, but every secret sits in service memory and, if sent in the environment, in a block other processes of the same user can read; adding, removing or refreshing a secret needs a second push path.
- The Local Service encrypts with its own key: rejected, there is no OS-protected place for that key outside Electron, and `safeStorage` is only available in the main process.

## Consequences

- If `safeStorage` is unavailable (including the Linux `basic_text` backend), connections that need a secret cannot be added. There is no plaintext fallback. Local-address connections without a key still work.
- Windows protects the data with DPAPI: other Windows users and other machines cannot decrypt it, but **any app running as the same Windows user can**. Dozu documents this and does not claim more.
- A secret that cannot be decrypted (a restored profile, a reset Windows password) marks its connection as needing to be re-entered; it never crashes the app.
- The Local Service must reach the main process: outside the Desktop App (the Website development build) there is no secret store, and a developer points the service at a Provider with `DOZU_DEV_AI_*` environment variables instead.
- Sign-in kinds (#80, #81) keep their tokens in the same file; the main process refreshes them and answers `get` with a fresh access token and an expiry. The refresh token never leaves the main process. A sign-in connection has no address of its own, so its token is sent only where the Provider's definition says. How to add one: `apps/api/src/ai/providers/README.md`.
- Electron 39 has only the synchronous `safeStorage` calls (`encryptString`, `decryptString`, `isEncryptionAvailable`). The vault uses them behind a small interface; when Electron is upgraded to a version with the async calls, only that interface's adapter changes.
- Developer-only connection for the Website build: set `DOZU_DEV_AI_KIND` (any Provider kind that needs no sign-in, such as `openai`, `google`, `ollama` or `openai-compatible`), `DOZU_DEV_AI_MODEL`, and optionally `DOZU_DEV_AI_BASE_URL` and `DOZU_DEV_AI_KEY`. The key comes from the developer's own environment and is never written anywhere by Dozu.
- The two packages share no module, so the message names are written twice and pinned by a contract test.

# Windows desktop provider credentials (#31)

Windows desktop stores user-supplied generation credentials in the private PostgreSQL cluster as AES-256-GCM envelopes. On first launch Electron creates a random storage key and wraps it with Windows DPAPI through `safeStorage`. The wrapped key lives at `%LOCALAPPDATA%\Do-Zu\Dozu\secrets\provider-storage.bin`. The managed supervisor passes the plaintext storage key to Express for that launch. Express validates and removes the environment variable before it starts serving requests. [Electron secure storage](https://www.electronjs.org/docs/latest/api/safe-storage), [Node.js authenticated encryption](https://nodejs.org/docs/latest-v22.x/api/crypto.html)

```mermaid
flowchart TD
  W[Electron wraps or opens the storage key with Windows DPAPI] --> E[Express initializes desktop credential storage]
  E --> M[Migration 009 encrypts existing rows in one PostgreSQL transaction]
  U[Owner enters or replaces a provider key] --> A[Authenticated admin API]
  A --> S[Seal key with a fresh nonce]
  M --> P[(Local PostgreSQL ciphertext)]
  S --> P
  A --> R[Return masked key with metadata]
  P --> G[Open the key inside Express for a generation request]
  G --> C[Send credential to the configured provider]
```

Migration 009 encrypts legacy key values while preserving their IDs, provider links, and usage history. It adds a desktop database check for the envelope format. Startup validates a saved key where one exists. Windows storage failures and authentication failures in encrypted data stop credential initialization. Desktop reads and mutations return a fixed mask. Leaving the edit field blank keeps the saved credential. Search in the desktop API matches provider names. The website still uses its existing credential storage, response shapes, and search behavior.

The wrapped key is inside the app-owned profile. The uninstaller’s Delete choice removes it along with the database. DPAPI protects the storage key from other Windows users. A process running under the same account with access to the profile can use that account's DPAPI privileges. Migration changes live database rows. Earlier PostgreSQL artifacts or copies could still contain plaintext from older development builds. Rotate any real provider keys previously saved there. Release acceptance still requires a cross-account test and a signed installer upgrade.

## Windows developer verification

The API production build and web typecheck passed. AES-GCM checks covered a Unicode round trip, fresh nonces, a missing storage key, plaintext input, and an altered authentication tag. A pre-change desktop API first saved a fake provider key and finished a queued generation job. After restarting against the same PostgreSQL cluster with the updated API, migration 009 sealed the key, masked the admin response, and preserved the queued result. Generation succeeded with both the migrated key and a replacement key sent through the admin API. The test then removed the key through the admin API and verified the storage key was wrapped by Electron. The generation provider was a disposable loopback fixture.

The full supervisor reached its existing FastAPI readiness deadline before Express could start. The successful credential runs used real Electron, PostgreSQL, Express, and Next.js, with FastAPI omitted and a longer API readiness wait in the test supervisor. The shipped supervisor's deadlines remain unchanged. The updated renderer and credential migration are included in the verified [Windows 0.1.0 unsigned setup](windows-desktop-nsis.md).

The assembled 0.1.0 supervisor then passed with all four services and the normal readiness deadlines. The test created a new key through the admin API, checked its masked response and encrypted database row, and generated through a loopback provider. It also verified Vietnamese embedding and local renderer notifications with external browser requests blocked.

The normal 0.1.0 executable opened its study window in 23.6 seconds with a fresh test profile and 19.6 seconds on restart. Both launches used the same PostgreSQL cluster and identical DPAPI-wrapped provider storage file. A separate attempt to reuse a profile created by the Electron diagnostic fixture stopped at `safeStorage` decryption. Signed installation and real-key migration through the installer remain release checks.

The normal 0.1.0 executable opened the same disposable profile previously used by the packaged 0.0.0 executable. It preserved the PostgreSQL cluster identifier and wrapped database password, created its provider storage file, and stopped all local services cleanly. The older packaged profile had no provider key. Migration of a populated key was covered separately in the old-to-new API fixture.

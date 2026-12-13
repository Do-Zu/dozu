# Adding a Provider

One Provider is one module in each place, and shared code never branches on which Provider it is. So two people can
build two Providers at the same time without touching each other's files.

| Where | File | What it says |
|---|---|---|
| Local Service | `apps/api/src/ai/providers/<kind>.ts` | How to build a model, list models, and what the models can do |
| Desktop App | `apps/desktop/src/signin/<kind>.ts` | Sign-in Providers only: sign in, refresh, revoke |
| Web | `apps/web/src/constants/providers/<kind>.ts` | Name, how the Learner connects, hint |
| Web text | `apps/web/messages/{en,vi}/providers.json` | `presets.<name>.hint` |

A new Provider also adds one line to each `index.ts`. `chatgpt`, `copilot`, `ollama`, `lm-studio` and `llama-cpp`
already have their files and lines: replace or extend your own file only.

The `kind` is the same string everywhere, 32 characters at most. It is stored with every connection, so never rename a
released one. No database migration is needed for a new kind.

## Local Service: `ProviderDefinition` (`definition.ts`)

- `auth`: `api-key`, `optional-key` or `oauth`.
- `createModel` returns an AI SDK `LanguageModel`. It is called for every request, with the current key or token.
- `listModels` returns `{ id, label?, contextWindow? }`. It is also the connection test. Use the `fetchJson` you are
  given: it refuses redirects and keeps the key out of errors.
- `capabilities(modelId)`: how to ask for JSON (`schema`, `json`, `prompt`) and the reply ceiling.

Whatever a Provider cannot accept or does differently is handled inside its definition, not in `llmClient`:

- **Request limits** (no `temperature`, no system message, streaming only): wrap the model with `wrapLanguageModel` and
  your own middleware. `transformParams` rewrites the request; `wrapGenerate` can collect a stream.
- **No HTTP API** (a vendor SDK): implement the AI SDK `LanguageModel` interface over the SDK.
- **Its own errors** (usage limit, plan not eligible): in the same middleware, throw `ProviderError(message, status)`
  from `../errors`. The message reaches the Learner; 429 stays 429.

A local runner starts from `openAICompatible(kind, overrides)` (`openaiCompatibleBase.ts`) and overrides what it does
better, for example `listModels` to report `contextWindow`, or `capabilities` to ask for a JSON schema.

## Desktop App: `SignInProvider` (`signin/types.ts`)

Write `signIn`, `refresh` and optionally `revoke`, then export the object in place of `null`. The UI offers the
Provider as soon as it is not `null`, so do that in the same change as the Local Service definition.

- `signIn` returns tokens. For a browser redirect, run your own loopback listener on `127.0.0.1`; for a device flow,
  call `context.showCode`. Stop when `context.signal` aborts.
- Throw `SignInError(message)` for something the Learner should read, `SignInExpiredError` from `refresh` when only
  signing in again will do. Never put a token or code in an error.
- Storing, encrypting, refreshing before expiry, saving rotated refresh tokens and handing the access token to the
  Local Service are already done (`signin-vault.ts`). The web never sees a token (ADR 0010).
- A connection has no address and no key: the token goes only where your definition sends it.

## Web: `ProviderPreset` (`constants/providers/types.ts`)

`authMode` is `api-key`, `local` or `sign-in`. Set `warningKey` for something to read before connecting and
`manageUsageUrl` to link the Provider's usage page from the connection card. The dialog, card and model picker are
shared and need no change.

## Tests

Each Provider brings its own test file (`src/ai/__tests__/<kind>.test.ts` in the API,
`apps/desktop/test/signin-<kind>.test.ts`). Run:

```sh
pnpm --filter api-services test -- src/ai src/services/ai
pnpm --filter dozu-desktop test
pnpm --filter dozu-ui-service test
```

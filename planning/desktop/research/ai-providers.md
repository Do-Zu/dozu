# Desktop: bring-your-own AI provider

Research date: 2026-12-06. Scope: the open-source, single-user Dozu desktop app with no Dozu backend.
Question: how should users connect their own AI provider? That covers per-usage API keys, consumer subscriptions (ChatGPT, Claude, Copilot, Google AI) and local LLMs.

Every policy claim below is cited to the vendor's own docs or terms. Policies in this area changed several times during 2026, so re-check the cited pages before shipping.

---

## 1. What the code does today

### Providers and SDKs

- The only LLM SDK is `openai` `4.104.0` (`apps/api/package.json:117`). There is no Anthropic, Google, Vercel AI SDK or Ollama dependency.
- Every provider is reached through the OpenAI SDK with a DB-configured `baseURL`. In practice that means OpenAI-compatible endpoints such as OpenRouter, Google's OpenAI-compatible endpoint and DeepSeek.
  - `apps/api/src/services/generative/llm/strategies/providers/openai/openai.service.ts:47-50`: `new OpenAI({ apiKey, baseURL })`.
  - `apps/api/src/services/generative/llm/factory/llmStrategy.factory.ts:9-14`: both `'openai'` and `'google'` return `OpenAIService`.
  - `apps/api/src/services/generative/llm/strategies/providers/google/gooogle-studio.service.ts:1-3` is an empty `//TODO` class.
  - `apps/api/src/constants/openapi.ts:8-24` hard-codes OpenRouter-style `:free` model IDs such as `deepseek/deepseek-chat:free` and `meta-llama/llama-4-maverick:free`.
- Embeddings do not call an LLM provider. They go to a separate HTTP service at `EMBEDDING_API_URL` (`apps/api/src/services/embedding/v1/api/api.ts:7`).
- Transcription uses a whisper.cpp server or CLI (`apps/api/src/features/whisper/`).

### Configuration and key storage

- Drizzle schema in `apps/api/src/models/llmIntegrate.model.ts`:
  - `llm_providers` (name, `base_url`, `is_default`, `index`): lines 25-34.
  - `llm_models` (per provider, `priority`, `is_default`): lines 37-56.
  - `provider_llm_api_keys`: `key_value: text NOT NULL` at line 67, plus `key_type` free/paid, `status` and `usage_limit_per_day`.
  - `llm_api_key_model` (RPM/RPD per key×model): lines 75-94.
- **API keys are stored in plaintext.** I found no encrypt or decrypt step anywhere.
  - The admin service returns `keyValue` to the UI (`apps/api/src/services/admin/llmApiKey.service.ts:38,76`).
  - It even searches keys with `ilike` (`llmApiKey.service.ts:27`).
- The admin UI that manages these tables is at `apps/web/src/app/[locale]/admin/{llm-providers,llm-api-keys,llm-models,llm-api-key-models}`.

### How a model is chosen

- **Models are not chosen per feature.** `BaseLLMProvider.getDefaultLLMProviderFromDatabase()` loads one global default provider, key and model (`apps/api/src/services/generative/llm/core/baseLLM.abstract.ts:138-179`).
- Redis RPM/RPD counters drive automatic model switching inside that provider: `checkAndUpdateRateLimits` (`baseLLM.abstract.ts:185-210`) and `switchToNextModel` (`:263-312`). A TODO notes that the switch logic corrupts state (`:280`).
- Every generative service creates its own `OpenAIService` (`apps/api/src/services/generative/base/base.abstract.ts:64`).

### Where LLM calls happen

| Call site | Mode | Output format |
|---|---|---|
| `openai.service.ts:153-163` `createStream` | `chat.completions` with `stream: true` and `include_usage` | caller-supplied `response_format` |
| `openai.service.ts:206-213` `createCompletion` (used by `generate()`, `:121-125`) | non-streaming | `response_format: { type: 'json_object' }` always |
| `openai.service.ts:226-254` `handleProcessStreamContent` | async generator yielding text deltas | passes `response_format` |
| `services/generative/base/base.abstract.ts:160` | collects a stream into a string, with retries | none |
| `services/generative/v1/generate.service.ts:93` | `generate(prompt)` | json_object |
| `services/generative/v3/generative.service.ts:309-316` `streamGenerateContent` | streaming | `getResponseFormatForGenerationType` (`:629-640`): `text` for `short_summary`, otherwise `json_object` |
| `services/generative/v3/mindmap.generate.service.ts:432-438` | non-streaming | `json_object`. The class takes an injected `OpenAI` client (`:27-31`), but nothing constructs it, so `OpenAIService.mindmapService` is never set |
| `libs/aws/lambda/generate/handler.ts:243-278` | non-streaming in AWS Lambda | `json_object` |

- The v3 service ships the **raw API key inside the Lambda event payload** (`generative.service.ts:369-370, 423-424`; checked at `handler.ts:97`).

### Structured output

- The code uses only JSON mode (`json_object`) plus prompt instructions such as "no code fences" (`openai.service.ts:24-26`).
- `json_schema` is listed in a type (`base.abstract.ts:17`) but never used. Parsing is `convertJsonToArray(fullContent)`, a best-effort parse.

### What this means for the desktop app

- The current design assumes admins, Postgres, Redis rate-limit pools and Lambda. A single local user needs none of it.
- What carries over is the useful idea: **one OpenAI-compatible client plus a configurable `baseURL`**, together with the prompts and parsers.

---

## 2. Can each kind of provider be used legitimately?

### (a) Pay-per-use API keys: ALLOWED

The user pastes their own key and is billed directly. Every vendor designs for this.

- **Anthropic API:** developers "should use API key authentication through Claude Console or a supported cloud provider". Customers may configure their own keys "provided the resulting usage is billed to the key owner". Source: https://code.claude.com/docs/en/legal-and-compliance
- **Google Gemini API (AI Studio key):** allowed under the Gemini API Terms. On **Unpaid Services**, "human reviewers may read, annotate, and process your API input and output". The terms also say "Do not submit sensitive, confidential, or personal information to the Unpaid Services". Paid Services: "Google doesn't use your prompts ... or responses to improve our products." Effective 2026-03-23. Source: https://aistudio.google.com/docs/terms
  - **Action:** show this free-tier warning in the UI.
- **OpenAI API:** governed by the Business/Services terms, not the consumer Terms of Use. Source: https://openai.com/policies/row-terms-of-use/
- **OpenRouter:** API key, or an official OAuth PKCE flow that issues a user-controlled key.
  - It supports a localhost callback on any port, so it works for a desktop app.
  - Usage is billed to the user's own credits.
  - No developer secret is needed.
  - Source: https://openrouter.ai/docs/guides/overview/auth/oauth
  - This is the best "sign in" experience available for per-usage billing.
- **Azure OpenAI / Microsoft Foundry, Amazon Bedrock, Google Vertex AI:** customer-owned cloud credentials, which the Anthropic legal page explicitly accepts as "3P inference provider credential(s)".
  - These have first-party AI SDK packages: `@ai-sdk/azure`, `@ai-sdk/amazon-bedrock`, `@ai-sdk/google-vertex`. Source: https://ai-sdk.dev/docs/foundations/providers-and-models

### (b) Consumer subscriptions

#### ChatGPT (Go/Plus/Pro/Business): ALLOWED through the official Sign in with ChatGPT open-source flow (preview)

- OpenAI launched **Sign in with ChatGPT** with optional "ChatGPT plan usage" in Sept–Oct 2026.
- **Open-source and local apps are explicitly in scope:**
  - "ChatGPT plan usage is available to open-source projects, personal projects that run locally, and selected private apps."
  - "If you're building a paid or remotely hosted app, join the waitlist." Source: https://developers.openai.com/cookbook/articles/sign-in-with-chatgpt.md
  - "These docs explain ChatGPT plan usage for open-source and locally hosted apps." Source: https://developers.openai.com/siwc/token-sharing-open-source
- **How it works:**
  - OAuth with PKCE, a loopback callback on `127.0.0.1` and the system browser.
  - First-time **dynamic client registration** starts with `client_id=dynamic_agent_client`. "This direct flow needs neither a client secret nor a partner API key."
  - Scopes include `offline_access` and `chatgpt.tokens.use.direct`.
  - Inference goes to the public Responses API at `https://api.openai.com/v1` with the OAuth bearer token.
  - Sources: https://developers.openai.com/siwc/token-sharing-open-source/sign-in and the cookbook article above.
  - The cookbook also says to keep the runtime in the **main process**, which manages auth and protected storage. The renderer gets display data only.
- **What users control:**
  - Eligible plans are "Go, Plus, Pro, and Business".
  - Per-app weekly caps: "An app limit is a cap - not a separate pool of usage."
  - Spending credits after the cap is opt-in and off by default.
  - Source: https://help.openai.com/en/articles/20001542
- **Preview limitations that affect Dozu** (source: https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations):
  - Only the Responses API, never `chat.completions`. Requests must set `stream: true` and `store: false`.
  - **`temperature`, `top_p`** and several other parameters must be omitted.
  - System messages are rejected; use `instructions`.
  - `previous_response_id` is not allowed over HTTP.
  - No Files API and no transcription.
  - Usage-limit errors arrive mid-stream as `response.failed` with `subscription_sharing_usage_limit_exceeded`. Source: https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
  - I found no documentation on whether structured output (`text.format: json_schema`) works on this route. Verify with a spike.
- **Still prohibited:**
  - Any unofficial reuse of ChatGPT web or Codex CLI session tokens. The consumer Terms bar sharing credentials and "Automatically or programmatically extract data or Output", as well as attempts to "circumvent any rate limits". Effective 2026-01-01. Source: https://openai.com/policies/row-terms-of-use/
  - Use only the official SIWC flow.

#### Claude Free/Pro/Max/Ultra: PROHIBITED for Dozu to integrate

- Source: https://code.claude.com/docs/en/legal-and-compliance (section "Authentication and credential use"):
  - "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users."
  - "developers may not collect, store, or intermediate Claude.ai credentials or session tokens — sign-in to a Claude account must complete through Anthropic's own flow."
  - "Anthropic reserves the right to take measures to enforce these restrictions and may do so without prior notice."
- Consumer Terms §3: no access "through automated or non-human means, whether through a bot, script, or otherwise" except "via an Anthropic API Key or where we otherwise explicitly permit it". Effective 2025-10-08. Source: https://www.anthropic.com/legal/consumer-terms
- **Unclear grey zone: Dozu running the user's own, unmodified Claude Code CLI or Agent SDK under the user's login.**
  - The legal page says it does not "prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription".
  - A help-center update says "Claude Agent SDK, `claude -p`, and third-party app usage still draw from your subscription limits" (paused change, 2026-06-15; article dated 2026-10-30). Source: https://support.claude.com/en/articles/15036540
  - But the same legal page says developers building products, "including those using the Agent SDK", should use API keys.
  - **Recommendation:** do not ship this. If it is ever wanted, ask Anthropic first (the legal page links to sales for "questions about permitted authentication methods").
- **Allowed alternative:** an Anthropic API key. Max, Ultra and Team plans now include monthly API credits that work with a Console API key. Source: https://support.claude.com/en/articles/15036540

#### GitHub Copilot (Free/Pro/Pro+/Business): ALLOWED through the official Copilot SDK with a GitHub OAuth App

- **What the SDK offers:**
  - The Copilot SDK lists "OAuth GitHub App: use an OAuth GitHub App to authenticate users through your application and pass their credentials to the SDK", which requires each user's Copilot subscription. Source: https://docs.github.com/en/copilot/how-tos/copilot-sdk/auth/authenticate
  - "Copilot requests are made on behalf of each authenticated user, using their Copilot subscription." "Each user needs an active Copilot subscription." "Your application is responsible for token storage, refresh, and expiration handling." Source: https://docs.github.com/en/copilot/how-tos/copilot-sdk/set-up-copilot-sdk/github-oauth
- **Status, package and billing:**
  - README: "generally available and follows semantic versioning".
  - Node package `@microsoft/copilot-sdk`, which ships runtime artifacts, so no separate CLI install is needed.
  - Billing follows the Copilot CLI model, with each prompt counted against the user's allowance.
  - BYOK (OpenAI, Anthropic or Foundry keys) needs no subscription.
  - Source: https://raw.githubusercontent.com/github/copilot-sdk/HEAD/README.md
  - It entered public preview on 2026-04-07: https://github.blog/changelog/2026-04-07-copilot-sdk-in-public-preview/
- **Caveats:**
  - It is an **agent runtime** (sessions and tools), not a plain chat-completions endpoint. It adds a bundled binary.
  - Dozu would have to register a GitHub OAuth App. Its client ID would be public in an open-source app.
  - The Copilot section of GitHub's terms only points to GitHub ToS §J / the Generative AI Services Terms. Version effective 2026-08-27. Source: https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features
- **Unclear or risky:**
  - Calling the undocumented `api.githubcopilot.com` chat endpoint directly with a Copilot token pulled from VS Code or the CLI, as community "copilot-api" proxies do.
  - The Marketplace Developer Agreement counts the "GitHub Copilot API" as a GitHub API whose access token may not be shared. Source: https://docs.github.com/en/site-policy/github-terms/github-marketplace-developer-agreement
  - Avoid this. Use the SDK.

#### Google AI Pro/Ultra (Gemini CLI / Antigravity login): PROHIBITED

- "Directly accessing the services powering Gemini CLI" through third-party software (the page's example is OpenClaw with Gemini CLI OAuth) violates the terms and "may be grounds for suspension or termination of your account". Last updated 2026-04-10.
- Source: https://geminicli.com/docs/resources/tos-privacy
- Use a Gemini API key or Vertex instead.

### (c) Local LLMs: ALLOWED, no terms issue

All three expose OpenAI-compatible HTTP on localhost. Model licences (Llama, Qwen, Gemma and so on) are the user's concern.

| Server | Default base URL | Key | Structured output | Source |
|---|---|---|---|---|
| Ollama | `http://localhost:11434/v1/` | required by clients, ignored by server | JSON mode via `response_format`. `/v1/chat/completions`, `/v1/responses` (stateless), `/v1/embeddings`, `/v1/models`; tools supported, `tool_choice` not | https://docs.ollama.com/api/openai-compatibility |
| LM Studio | `http://localhost:1234/v1` | placeholder (`"lm-studio"`) | `response_format.json_schema` on `/v1/chat/completions`; also `/v1/responses`, `/v1/embeddings` | https://lmstudio.ai/docs/developer/openai-compat , https://lmstudio.ai/docs/developer/openai-compat/structured-output |
| llama.cpp `llama-server` | `http://127.0.0.1:9931/v1` (**the default port is now 9931**; older docs say 8080) | optional `--api-key` | `response_format` `json_object` / `json_schema` (constrained), grammars; SSE streaming; tool calling with `--jinja` | https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md |

---

## 3. Recommendation

### Provider abstraction: Vercel AI SDK in the Electron main process

- **Use the Vercel AI SDK (`ai`) in the Electron main process.** Replace the DB-driven `BaseLLMProvider`.
- **Why:**
  - First-party providers cover every API-key vendor: `@ai-sdk/openai`, `@ai-sdk/anthropic`, `@ai-sdk/google`, `@ai-sdk/azure`, `@ai-sdk/amazon-bedrock`, `@ai-sdk/google-vertex`, `@ai-sdk/mistral`, `@ai-sdk/deepseek`, `@ai-sdk/groq`, `@ai-sdk/xai` and others. Source: https://ai-sdk.dev/docs/foundations/providers-and-models
  - `@ai-sdk/openai-compatible` (`createOpenAICompatible({ baseURL, apiKey, headers, supportsStructuredOutputs })`) covers OpenRouter, LM Studio, llama.cpp, Ollama `/v1` and any custom endpoint. `apiKey` can be a function called before every request, so refreshed OAuth tokens drop in. Source: https://ai-sdk.dev/providers/openai-compatible-providers
  - Ollama's AI SDK providers are community-maintained (`ollama-ai-provider-v2`, `ai-sdk-ollama`; https://ai-sdk.dev/providers/community-providers/ollama). Prefer `openai-compatible` against `:11434/v1` unless native features are needed.
  - One streaming API (`streamText`) and schema-validated structured output (zod schema → JSON) replace today's `json_object` + `convertJsonToArray` with real validation. For providers without `json_schema`, such as Ollama `/v1`, fall back to JSON mode plus validation and a retry.
- **Provider kinds to model in settings** (one record per user-defined connection, with the secret stored separately):
  1. `api-key`: vendor (openai | anthropic | google | azure | bedrock | vertex | mistral | …) + key (+ endpoint/region where needed).
  2. `openai-compatible`: name + baseURL + optional key. Presets for OpenRouter, Ollama, LM Studio and llama.cpp.
  3. `oauth-openrouter`: PKCE flow that yields a normal OpenRouter key, then behaves like kind 2.
  4. `chatgpt-subscription` (phase 2): official SIWC OSS flow.
     - Use `@ai-sdk/openai` Responses model with `apiKey: () => getFreshAccessToken()`, or the `openai` SDK directly.
     - Enforce the preview constraints: stream only, `store:false`, no temperature or top_p, `instructions` in place of system messages. Map the `subscription_sharing_*` errors to UI.
  5. `copilot-subscription` (phase 3, optional): Copilot SDK + GitHub OAuth App. It has a different (agent-session) programming model, so put it behind the same `generateText/streamObject`-like Dozu interface with an adapter. Weigh the bundled runtime size.
  - **Do not offer** Claude.ai login or Google AI Pro login. Point those users to an API key; Claude Max, Ultra and Team now include API credits.
- **Model per feature:** store `{ feature → connectionId + modelId }` (summary, flashcards, quiz, mindmap and so on) with one global default. List models from each provider's `/v1/models` where available (OpenAI, OpenRouter, Ollama, LM Studio, llama.cpp, SIWC). Drop the RPM/RPD Redis switching. For a single user, a simple retry/backoff on 429 is enough.
- **Prompt changes:** remove the "system" role dependence (needed for SIWC). Remove the hard-coded `temperature` (SIWC rejects it, and reasoning models often ignore it).

### Storing secrets on Windows: Electron `safeStorage` (async API)

- **API:**
  - Prefer `safeStorage.encryptStringAsync` / `decryptStringAsync` / `isAsyncEncryptionAvailable`.
  - The synchronous `encryptString` / `decryptString` / `isEncryptionAvailable` are deprecated and slated for removal in Electron 46.
  - Call only after app `ready`.
  - Source: https://www.electronjs.org/docs/latest/api/safe-storage
- **What it protects against:**
  - On Windows the key comes from **DPAPI**. Data is protected from other OS users, "but other apps running in the same userspace can still access it".
  - The Windows Credential Manager has the same per-user boundary, so it adds no real isolation.
  - macOS uses Keychain. On Linux, use kwallet or libsecret, and **detect `basic_text`** via `getSelectedStorageBackend()` and warn the user.
- **Do not use `keytar`.** It was archived on 2022-12-15 and is read-only. Source: https://github.com/atom/node-keytar
- **Rules:**
  - Secrets (API keys, OAuth refresh/access tokens) live only in the main process. Store the encrypted blob in the app data dir or local DB, never in renderer `localStorage`.
  - The renderer sees only a masked key (`sk-…abcd`) and connection status through IPC.
  - Never log keys. Do not port the admin-style "return keyValue / search by key" behaviour.
  - For SIWC, OpenAI's sample writes a 0600 credential file. In Dozu, wrap that payload with `safeStorage` instead.
- **Threat-model note:** any process running as the same Windows user can decrypt DPAPI data. Document that, and offer "don't remember key" (session-only) as an option.

---

## 4. Open questions and items to verify with a spike

1. Does the SIWC Responses route accept `text.format: { type: "json_schema" }`? The docs are silent. If it doesn't, use JSON-in-text plus zod validation for that connection.
2. Does Dozu qualify as "open-source" for SIWC without the interest form? This matters if Dozu ever ships a paid or hosted variant, because "paid or remotely hosted" requires the waitlist.
3. Copilot SDK: bundled runtime size, whether a non-agentic single-shot completion with JSON output is practical, and whether to use GitHub OAuth device flow in a desktop app.
4. Re-check the Anthropic policy before release. The Agent SDK billing change was paused in June 2026 and could resume.

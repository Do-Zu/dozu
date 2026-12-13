# Copilot runs through the Copilot SDK with its runtime bundled

GitHub offers no plain completion API that a third-party app may call with a Copilot plan. The supported way is the Copilot SDK (`@microsoft/copilot-sdk`), which drives GitHub's agent runtime, a native program of about 224 MB on Windows x64. Dozu ships that runtime with the Desktop App and does not call unofficial endpoints (#81).

The Local Service starts the runtime as one child process on the first Copilot request and uses it as a text generator: `mode: "empty"`, no tools, our system prompt in place of the agent's, every permission request refused, one session per request that is deleted afterwards. It gets only the request's access token (never a `gh` or Copilot CLI sign-in on the computer) and an environment without Dozu's own secrets.

## Considered Options

- Use a Copilot CLI the Learner installed: smaller installer, but the Learner must install and update a developer tool, against the "no developer tools required" bar of #87, and versions would drift from the SDK.
- Download the runtime on first use: smaller installer, but Dozu would need a download, verification and update path of its own.
- Unofficial Copilot HTTP endpoints: rejected; they break without notice and GitHub does not permit them.

## Consequences

- The installer grows by about 224 MB (before compression) even for a Learner who never uses Copilot.
- The runtime cannot run from inside `app.asar`. `pnpm --filter dozu-desktop stage:copilot` copies it, unmodified and with its licence (`apps/desktop/licenses/copilot-runtime.txt`), to `dist/resources/copilot`; the installer (#87) must put that folder at `<resources>/copilot` and leave the `@microsoft/copilot-sdk-<platform>` package out of the app's own `node_modules`. The main process points the Local Service at it (`DOZU_COPILOT_RUNTIME_PATH`).
- The SDK version is pinned. An update changes the SDK and the runtime together and is checked against the settings above, because a new release may turn a feature on by default.
- The runtime has no temperature, reply limit or JSON mode, so structured output relies on the prompt and the check of the reply.
- It writes each prompt and reply under `<dataDir>/copilot` until the session is deleted; the folder is also emptied when the runtime starts, so a crash does not leave them behind for good.
- GitHub revokes a device-flow token only with the app's client secret, which Dozu does not have. Removing a connection deletes the token on this computer; the Learner removes Dozu's access on github.com.
- GitHub may train on the prompts and replies of personal plans unless the Learner turns that off; the add-connection dialog says so.

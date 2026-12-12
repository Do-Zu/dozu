# Dozu

Dozu is a local-first desktop delivery and a retained website. Both share the applications in `apps/web` and `apps/api`.

- `services/embedding` (Python) is no longer used. The Local Service computes embeddings itself ([ADR 0006](docs/adr/0006-embeddings-run-in-the-node-backend.md)). It is kept as a development reference ([ADR 0007](docs/adr/0007-python-is-a-development-tool.md)).
- Approved scope and platform requirements are in [planning](planning/README.md).

## Licensing

There are no plans, subscriptions, feature gates or payments. Every feature is unlocked ([ADR 0001](docs/adr/0001-desktop-is-personal-and-accountless.md)). The Website, a development build on the same Local Service, also has no usage caps.

## Scope and configuration

- Outgoing email is excluded from this version. Username/password signup and login remain. Email recovery and invitations are unavailable, but manual classroom invite links are retained. See the [email/URL follow-up](planning/email-removal/README.md) for exact behavior and checks.
- `BACKEND_BASE_URL` defaults to `http://localhost:3333`, using the configured API port. `BACK_END_URL` is accepted as an alias.

## Requirements

Use the following for the measured JavaScript baseline:

- **Node 22.22.0**
- **pnpm 10.28.2**
- The committed lockfile

These pins are reproducibility inputs. Release security and native-runtime acceptance remain open.

## Getting started

Run these from the repository root in Windows PowerShell, macOS or Linux:

```text
pnpm install --frozen-lockfile --ignore-scripts
pnpm verify:toolchain
pnpm verify:workspace
pnpm dev
pnpm build
pnpm package
```

- `dev:web` and `dev:api` run each application on its own.
- Before starting development or building the website, supply the genuine deployment-specific environment. Public Next variables are build-time inputs.
- `dev` does not provision PostgreSQL, Python/model resources or provider credentials.

## Packaging and running

- `package` builds both JavaScript applications and creates the standalone website at `apps/web/.package`. It does not produce a desktop installer or a self-contained API runtime.
- `package:web` selects the website.
- `start:web` launches that artifact with a default `localhost` bind.
- `start:api` starts the compiled API output using the workspace dependencies.
- Supply `PORT` and `HOSTNAME` for the website, and the required API configuration, through your shell or supervisor.

### Desktop data directory

Desktop supervision must set an absolute, writable **`DOZU_DATA_DIR`** before spawning the API. Existing website deployments keep their working-directory storage default. This setting relocates logs, uploads and conversion output. It is not full local-data or runtime integration.

## Not yet done

End-user installations must bundle their runtimes and assets and require no developer tools. The following are **unpassed**:

- The distribution path
- Full API startup and migrations
- Python, model and browser resources
- The native ABI matrix
- Clean-machine acceptance

See [#7 implementation and evidence](planning/toolchains/README.md) for exact checks, commands and limits.

Do not use the historical Lambda, cloud or Docker scripts as desktop setup commands.

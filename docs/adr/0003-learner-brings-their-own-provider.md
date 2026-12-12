# The Learner brings their own AI Provider

Dozu has no backend of its own, and a secret shipped inside an open-source app cannot stay secret, so the Desktop App does not include AI credentials. The Learner connects their own Provider (hosted services such as OpenAI, Anthropic or GitHub Copilot, or a local model runner) and Dozu uses it for every AI feature. Configuring Providers moves from Developer Admin screens to Learner settings.

## How the Learner connects a Provider

Each Provider is connected the way that Provider officially allows a third-party app to: signing in where an official sign-in exists (ChatGPT, GitHub Copilot), an API key where it doesn't (Anthropic, Google Gemini, OpenRouter), and a local address for a local model runner (Ollama, LM Studio). Sign-in alone was the first preference, but Anthropic does not allow third-party apps to use Claude.ai sign-in or a Claude plan's usage, so Claude is reached with an Anthropic API key. Secrets are stored encrypted by the operating system, never in the database ([ADR 0010](0010-main-process-holds-provider-secrets.md) says how the Local Service reaches them).

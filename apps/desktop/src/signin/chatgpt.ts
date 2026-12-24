/**
 * "Sign in with ChatGPT" (#80): OpenAI's flow for locally run apps. No client secret: the first sign-in registers
 * Dozu for this Learner and OpenAI issues a client id, the answer comes back to a listener on 127.0.0.1, and PKCE
 * ties the code to this process.
 * https://developers.openai.com/siwc/token-sharing-open-source
 *
 * Every message thrown here is written here: none may hold a token, a code or an address with either.
 */
import {
  createHash,
  createPublicKey,
  randomBytes,
  randomUUID,
  verify,
  type JsonWebKey,
} from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import {
  SignInError,
  SignInExpiredError,
  type SignInProvider,
  type SignInTokens,
} from "./types";

export interface ChatGptEndpoints {
  issuer: string;
  authorize: string;
  token: string;
  revoke: string;
  jwks: string;
}

/** As https://auth.openai.com/.well-known/openid-configuration lists them. Fixed, so a token is sent nowhere else. */
const ENDPOINTS: ChatGptEndpoints = {
  issuer: "https://auth.openai.com",
  authorize: "https://auth.openai.com/api/accounts/authorize",
  token: "https://auth.openai.com/api/accounts/oauth/token",
  revoke: "https://auth.openai.com/api/accounts/oauth/revoke",
  jwks: "https://auth.openai.com/.well-known/jwks.json",
};

const RESOURCE = "https://api.openai.com/v1";
const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
/** What a first sign-in sends as its client id. OpenAI answers with the id to use from then on. */
const REGISTER = "dynamic_agent_client";
const CALLBACK_PATH = "/auth/callback";
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

/** A refresh answered with one of these can only be fixed by signing in again. */
const EXPIRED_CODES = new Set([
  "invalid_grant",
  "invalid_client",
  "invalid_refresh_token",
  "token_expired",
  "refresh_token_expired",
  "refresh_token_invalidated",
  "refresh_token_reused",
]);

const FAILED = "ChatGPT could not finish the sign-in. Try again.";
const DECLINED = "The sign-in was declined on the ChatGPT page.";
const TIMED_OUT = "The sign-in took too long. Try again.";
const OTHER_ACCOUNT =
  "That was a different ChatGPT account from last time. Try again to add it.";
const NO_PLAN =
  "ChatGPT did not let Dozu use your plan. Plan use needs an eligible plan, such as ChatGPT Plus or Pro.";

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null;
const text = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : undefined;
const base64url = (bytes: Buffer): string => bytes.toString("base64url");

/** What is kept outside the vault: nothing secret, only what a later sign-in on this computer reuses. */
interface Registration {
  /** Names this installation to OpenAI. Made once. */
  hostId: string;
  /** The id OpenAI issued, bound to the account `subject` that registered it. */
  clientId?: string;
  subject?: string;
}

const registrationFile = (dataDir: string) =>
  path.join(dataDir, "chatgpt-signin.json");

async function loadRegistration(dataDir: string): Promise<Registration> {
  try {
    const saved: unknown = JSON.parse(
      await fs.promises.readFile(registrationFile(dataDir), "utf8"),
    );
    if (isObject(saved) && text(saved.hostId)) {
      return {
        hostId: String(saved.hostId),
        clientId: text(saved.clientId),
        subject: text(saved.subject),
      };
    }
  } catch {
    // none yet, or damaged: start again
  }
  return { hostId: `urn:uuid:${randomUUID()}` };
}

async function saveRegistration(
  dataDir: string,
  registration: Registration,
): Promise<void> {
  const file = registrationFile(dataDir);
  await fs.promises.mkdir(dataDir, { recursive: true });
  await fs.promises.writeFile(`${file}.tmp`, JSON.stringify(registration), {
    encoding: "utf8",
    mode: 0o600,
  });
  await fs.promises.rename(`${file}.tmp`, file);
}

const forgetClient = (dataDir: string, { hostId }: Registration) =>
  saveRegistration(dataDir, { hostId });

const PAGE = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Dozu</title>
<body style="font-family:system-ui,sans-serif;margin:4rem auto;max-width:28rem;text-align:center">
<p>You can close this tab and return to Dozu.</p>
<p lang="vi">Bạn có thể đóng thẻ này và quay lại Dozu.</p>
</body></html>`;

/** Waits on 127.0.0.1 for the one redirect that carries this sign-in's `state`. */
async function listenForCallback(
  state: string,
  signal: AbortSignal,
  timeoutMs: number,
) {
  let settle!: {
    resolve(params: URLSearchParams): void;
    reject(error: Error): void;
  };
  const result = new Promise<URLSearchParams>(
    (resolve, reject) => (settle = { resolve, reject }),
  );
  result.catch(() => undefined); // may fail before anyone waits for it

  const server = http.createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    // any page or program can call this port: only the request holding our state counts
    if (
      request.method !== "GET" ||
      url.pathname !== CALLBACK_PATH ||
      url.searchParams.get("state") !== state
    ) {
      response.writeHead(404, { Connection: "close" }).end();
      return;
    }
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      Connection: "close",
    });
    response.end(PAGE, () => settle.resolve(url.searchParams));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const onAbort = () => settle.reject(new SignInError(FAILED));
  signal.addEventListener("abort", onAbort);
  if (signal.aborted) onAbort();
  const timer = setTimeout(
    () => settle.reject(new SignInError(TIMED_OUT)),
    timeoutMs,
  );

  return {
    redirectUri: `http://127.0.0.1:${(server.address() as AddressInfo).port}${CALLBACK_PATH}`,
    result,
    close(): void {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      server.close();
      server.closeAllConnections();
    },
  };
}

export interface ChatGptSignInOptions {
  /** Replaceable so a test can use a fake OAuth server. */
  endpoints?: ChatGptEndpoints;
  now?: () => number;
  timeoutMs?: number;
  /** Waits between attempts to revoke. */
  revokeDelaysMs?: readonly number[];
}

export function createChatGptSignIn(
  options: ChatGptSignInOptions = {},
): SignInProvider {
  const endpoints = options.endpoints ?? ENDPOINTS;
  const now = options.now ?? Date.now;
  const revokeDelaysMs = options.revokeDelaysMs ?? [500, 2000];

  const request = (
    url: string,
    init: RequestInit = {},
    signal?: AbortSignal,
  ) => {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    return fetch(url, {
      ...init,
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  };

  const post = (
    url: string,
    form: Record<string, string>,
    signal?: AbortSignal,
  ) =>
    request(url, { method: "POST", body: new URLSearchParams(form) }, signal);

  const jsonOf = async (response: Response): Promise<Json> => {
    const body: unknown = await response.json().catch(() => undefined);
    return isObject(body) ? body : {};
  };

  /** OAuth errors are a string `error`; OpenAI also answers `{ error: { code } }`. */
  const codeOf = (body: Json): string | undefined => {
    if (typeof body.error === "string") return body.error;
    const detail = isObject(body.error)
      ? body.error
      : isObject(body.detail)
        ? body.detail
        : body;
    return text(detail.code);
  };

  const tokensFrom = (body: Json, clientId: string): SignInTokens => {
    const accessToken = text(body.access_token);
    if (!accessToken) throw new SignInError(FAILED);
    const lifetime =
      typeof body.expires_in === "number" && body.expires_in > 0
        ? body.expires_in
        : 3600;
    const data: Record<string, string> = { clientId };
    // the format is not documented: a date, or seconds since 1970
    const earliest = body.earliest_refresh_at;
    const earliestMs =
      typeof earliest === "number"
        ? earliest < 1e12
          ? earliest * 1000
          : earliest
        : typeof earliest === "string"
          ? Date.parse(earliest)
          : NaN;
    if (Number.isFinite(earliestMs))
      data.earliestRefreshAt = String(earliestMs);
    const tokens: SignInTokens = {
      accessToken,
      expiresAt: now() + lifetime * 1000,
      data,
    };
    const refreshToken = text(body.refresh_token);
    if (refreshToken) tokens.refreshToken = refreshToken;
    return tokens;
  };

  /** The ID token says who signed in. It is checked, read and dropped. */
  const claimsOf = async (
    idToken: unknown,
    clientId: string,
    nonce: string,
  ): Promise<Json> => {
    const [head, payload, signature] = String(idToken ?? "").split(".");
    if (!signature) throw new SignInError(FAILED);
    const read = (part: string): Json =>
      JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    const header = read(head);
    const claims = read(payload);

    const keys = (await jsonOf(await request(endpoints.jwks))).keys;
    const jwk = Array.isArray(keys)
      ? keys.find(
          (key): key is JsonWebKey =>
            isObject(key) && key.kid === header.kid && key.kty === "RSA",
        )
      : undefined;
    const signed =
      header.alg === "RS256" &&
      jwk !== undefined &&
      verify(
        "RSA-SHA256",
        Buffer.from(`${head}.${payload}`),
        createPublicKey({ key: jwk, format: "jwk" }),
        Buffer.from(signature, "base64url"),
      );

    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const authorized =
      claims.azp === undefined
        ? audiences.length === 1
        : claims.azp === clientId;
    const current =
      typeof claims.exp === "number" && claims.exp * 1000 + 5000 > now();
    if (
      !signed ||
      !authorized ||
      !current ||
      !audiences.includes(clientId) ||
      claims.iss !== endpoints.issuer ||
      claims.nonce !== nonce ||
      !text(claims.sub)
    ) {
      throw new SignInError(FAILED);
    }
    return claims;
  };

  const revoke = async (tokens: SignInTokens): Promise<void> => {
    const clientId = tokens.data?.clientId;
    if (!clientId) return;
    const form = {
      client_id: clientId,
      token: tokens.refreshToken ?? tokens.accessToken,
      token_type_hint: tokens.refreshToken ? "refresh_token" : "access_token",
    };
    for (let attempt = 0; ; attempt++) {
      const status = await post(endpoints.revoke, form).then(
        (response) => response.status,
        () => 0,
      );
      if (status >= 200 && status < 300) return;
      const retryable = status === 0 || status >= 500;
      if (!retryable || attempt >= revokeDelaysMs.length) {
        throw new Error(
          `ChatGPT did not confirm the sign-out (HTTP ${status})`,
        );
      }
      await new Promise((resolve) =>
        setTimeout(resolve, revokeDelaysMs[attempt]),
      );
    }
  };

  return {
    kind: "chatgpt",

    async signIn({ dataDir, openInBrowser, signal }) {
      const registration = await loadRegistration(dataDir);
      const { clientId: known, subject } = registration;
      // kept before the browser opens: the installation id must be the same from the first request on
      await saveRegistration(dataDir, registration);

      const state = base64url(randomBytes(24));
      const nonce = base64url(randomBytes(24));
      const verifier = base64url(randomBytes(48));
      const listener = await listenForCallback(
        state,
        signal,
        options.timeoutMs ?? SIGN_IN_TIMEOUT_MS,
      );
      let keepClient = false;

      try {
        const url = new URL(endpoints.authorize);
        url.search = new URLSearchParams({
          client_id: known ?? REGISTER,
          ...(known ? {} : { agent_name_hint: "Dozu" }),
          ext_agent_host_id: registration.hostId,
          response_type: "code",
          redirect_uri: listener.redirectUri,
          scope: SCOPE,
          resource: RESOURCE,
          state,
          nonce,
          code_challenge_method: "S256",
          code_challenge: base64url(
            createHash("sha256").update(verifier).digest(),
          ),
        }).toString();
        await openInBrowser(url.toString());

        const answer = await listener.result;
        if (answer.get("error")) {
          const declined = answer.get("error") === "access_denied";
          keepClient = declined;
          throw new SignInError(declined ? DECLINED : FAILED);
        }
        const code = answer.get("code");
        const issued = answer.get("client_id") ?? undefined;
        const clientId = issued ?? known;
        if (
          !code ||
          !clientId ||
          clientId === REGISTER ||
          (known && clientId !== known)
        ) {
          throw new SignInError(FAILED);
        }

        const response = await post(
          endpoints.token,
          {
            grant_type: "authorization_code",
            client_id: clientId,
            code,
            code_verifier: verifier,
            redirect_uri: listener.redirectUri,
            resource: RESOURCE,
          },
          signal,
        );
        if (!response.ok) {
          // OpenAI: a refused code is thrown away and the next try keeps the client id
          keepClient = codeOf(await jsonOf(response)) === "invalid_grant";
          throw new SignInError(FAILED);
        }
        const body = await jsonOf(response);
        const tokens = tokensFrom(body, clientId);
        const claims = await claimsOf(body.id_token, clientId, nonce);
        if (known && subject && claims.sub !== subject) {
          await revoke(tokens).catch(() => undefined);
          throw new SignInError(OTHER_ACCOUNT);
        }
        await saveRegistration(dataDir, {
          hostId: registration.hostId,
          clientId,
          subject: String(claims.sub),
        });

        if (
          !String(body.scope ?? "")
            .split(" ")
            .includes(PLAN_SCOPE)
        ) {
          // a sign-in that cannot use the plan is no connection
          await revoke(tokens).catch(() => undefined);
          throw new SignInError(NO_PLAN);
        }
        const account = text(claims.email);
        return account ? { tokens, account } : { tokens };
      } catch (error) {
        // A saved client id works for one account and workspace only. Unless only the consent or the code was
        // refused, the next try registers afresh, so it can never stay stuck.
        if (known && !keepClient)
          await forgetClient(dataDir, registration).catch(() => undefined);
        if (error instanceof SignInError) throw error;
        throw new SignInError(FAILED);
      } finally {
        listener.close();
      }
    },

    async refresh(tokens, { dataDir }) {
      const clientId = tokens.data?.clientId;
      if (!clientId || !tokens.refreshToken) throw new SignInExpiredError();
      if (Number(tokens.data?.earliestRefreshAt) > now()) {
        // the vault keeps using the current token while it lasts
        throw new Error("ChatGPT does not allow a refresh yet");
      }
      const response = await post(endpoints.token, {
        grant_type: "refresh_token",
        client_id: clientId,
        refresh_token: tokens.refreshToken,
        resource: RESOURCE,
      });
      const body = await jsonOf(response);
      if (!response.ok) {
        const code = codeOf(body);
        if (!code || !EXPIRED_CODES.has(code)) {
          throw new Error(`ChatGPT refresh failed (HTTP ${response.status})`);
        }
        if (code === "invalid_client") {
          const registration = await loadRegistration(dataDir);
          if (registration.clientId === clientId)
            await forgetClient(dataDir, registration);
        }
        throw new SignInExpiredError();
      }
      return tokensFrom(body, clientId);
    },

    revoke,
  };
}

export const chatgptSignIn: SignInProvider | null = createChatGptSignIn();

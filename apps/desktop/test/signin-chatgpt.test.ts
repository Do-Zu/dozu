import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  createHash,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { createSecretVault } from "../src/secrets/secret-vault";
import {
  createChatGptSignIn,
  type ChatGptEndpoints,
} from "../src/signin/chatgpt";
import { createSignInController } from "../src/signin/signin-controller";
import { createSignInVault } from "../src/signin/signin-vault";
import {
  SignInError,
  SignInExpiredError,
  type SignInTokens,
} from "../src/signin/types";

const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const CODE = "authorization-code-secret";
const SECRETS = ["access-secret", "refresh-secret", CODE];
const HOUR = 60 * 60_000;

const { publicKey, privateKey } = generateKeyPairSync("rsa", {
  modulusLength: 2048,
});
const stranger = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;

interface Posted {
  path: string;
  form: Record<string, string>;
}

/** How the fake answers. Each test changes what it is about. */
interface Script {
  claims: Record<string, unknown>;
  key: KeyObject;
  scope: string;
  token?: { status: number; body: unknown };
  revokeStatus: number[];
}

let server: http.Server;
let endpoints: ChatGptEndpoints;
let posted: Posted[];
let script: Script;
let dir: string;
let nonce: string;
let issuedClient: string;
let time: number;

const base64url = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

function idToken(clientId: string): string {
  const head = base64url({ alg: "RS256", kid: "key-1" });
  const payload = base64url({
    iss: endpoints.issuer,
    aud: clientId,
    sub: "user-1",
    email: "learner@example.com",
    exp: Math.floor(time / 1000) + 3600,
    nonce,
    ...script.claims,
  });
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(`${head}.${payload}`),
    script.key,
  ).toString("base64url");
  return `${head}.${payload}.${signature}`;
}

beforeAll(async () => {
  server = http.createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      const form = Object.fromEntries(new URLSearchParams(raw));
      if (request.method === "POST") posted.push({ path: request.url!, form });
      const reply = (status: number, body?: unknown) => {
        response.writeHead(status, {
          "content-type": "application/json",
          connection: "close",
        });
        response.end(body === undefined ? "" : JSON.stringify(body));
      };
      if (request.url === "/jwks") {
        return reply(200, {
          keys: [{ ...publicKey.export({ format: "jwk" }), kid: "key-1" }],
        });
      }
      if (request.url === "/revoke")
        return reply(script.revokeStatus.shift() ?? 200);
      if (script.token) return reply(script.token.status, script.token.body);
      const refreshing = form.grant_type === "refresh_token";
      return reply(200, {
        access_token: refreshing ? "access-secret-2" : "access-secret-1",
        refresh_token: refreshing ? "refresh-secret-2" : "refresh-secret-1",
        expires_in: 3600,
        ...(refreshing
          ? {}
          : { id_token: idToken(form.client_id), scope: script.scope }),
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  endpoints = {
    issuer: base,
    authorize: `${base}/authorize`,
    token: `${base}/token`,
    revoke: `${base}/revoke`,
    jwks: `${base}/jwks`,
  };
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "dozu-chatgpt-"));
  posted = [];
  time = Date.now();
  issuedClient = "oaiapp_1";
  script = {
    claims: {},
    key: privateKey,
    scope: `openid ${PLAN_SCOPE}`,
    revokeStatus: [],
  };
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const provider = (timeoutMs?: number) =>
  createChatGptSignIn({
    endpoints,
    now: () => time,
    revokeDelaysMs: [1, 1],
    timeoutMs,
  });

/** Plays the system browser: reads what Dozu asked for and calls its listener back. */
function browser(
  answer: (
    asked: URLSearchParams,
  ) => Record<string, string> | null = () => ({}),
) {
  const opened: URL[] = [];
  const pages: string[] = [];
  const open = async (href: string): Promise<void> => {
    const url = new URL(href);
    opened.push(url);
    nonce = url.searchParams.get("nonce")!;
    const extra = answer(url.searchParams);
    if (!extra) return;
    const back = new URL(url.searchParams.get("redirect_uri")!);
    const registering =
      url.searchParams.get("client_id") === "dynamic_agent_client";
    back.search = new URLSearchParams({
      state: url.searchParams.get("state")!,
      code: CODE,
      ...(registering ? { client_id: issuedClient } : {}),
      ...extra,
    }).toString();
    pages.push(await (await fetch(back)).text());
  };
  return { open, opened, pages };
}

const signIn = (
  open: (url: string) => Promise<void>,
  signal = new AbortController().signal,
  timeoutMs?: number,
) =>
  provider(timeoutMs).signIn({
    dataDir: dir,
    signal,
    openInBrowser: open,
    showCode: vi.fn(),
  });

const stateFile = () =>
  fs.readFileSync(path.join(dir, "chatgpt-signin.json"), "utf8");

const rejection = async (promise: Promise<unknown>): Promise<Error> => {
  const error = await promise.then(
    () => {
      throw new Error("expected a failure");
    },
    (caught: Error) => caught,
  );
  for (const secret of SECRETS)
    expect(`${error.message}\n${error.stack}`).not.toContain(secret);
  return error;
};

describe("ChatGPT sign-in", () => {
  it("registers Dozu on the first sign-in, with PKCE and a loopback address, and keeps no token on disk", async () => {
    const { open, opened, pages } = browser();

    const result = await signIn(open);

    const asked = Object.fromEntries(opened[0].searchParams);
    expect(opened[0].origin + opened[0].pathname).toBe(endpoints.authorize);
    expect(asked).toMatchObject({
      client_id: "dynamic_agent_client",
      agent_name_hint: "Dozu",
      response_type: "code",
      code_challenge_method: "S256",
      resource: "https://api.openai.com/v1",
      scope: `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`,
    });
    expect(asked.ext_agent_host_id).toMatch(/^urn:uuid:/);
    expect(asked.redirect_uri).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/,
    );
    expect(asked.state).not.toBe(asked.nonce);

    const [{ form }] = posted;
    expect(form).toMatchObject({
      grant_type: "authorization_code",
      client_id: "oaiapp_1",
      code: CODE,
      redirect_uri: asked.redirect_uri,
      resource: "https://api.openai.com/v1",
    });
    expect(
      createHash("sha256").update(form.code_verifier).digest("base64url"),
    ).toBe(asked.code_challenge);
    expect(form).not.toHaveProperty("client_secret");

    expect(result).toEqual({
      tokens: {
        accessToken: "access-secret-1",
        refreshToken: "refresh-secret-1",
        expiresAt: time + HOUR,
        data: { clientId: "oaiapp_1" },
      },
      account: "learner@example.com",
    });
    expect(pages[0]).toContain("return to Dozu");
    expect(stateFile()).toContain("oaiapp_1");
    for (const secret of [...SECRETS, "learner@example.com"])
      expect(stateFile()).not.toContain(secret);
  });

  it("uses the issued client id and the same installation id from then on", async () => {
    const first = browser();
    await signIn(first.open);
    const second = browser();

    await signIn(second.open);

    const asked = second.opened[0].searchParams;
    expect(asked.get("client_id")).toBe("oaiapp_1");
    expect(asked.has("agent_name_hint")).toBe(false);
    expect(asked.get("ext_agent_host_id")).toBe(
      first.opened[0].searchParams.get("ext_agent_host_id"),
    );
  });

  it("keeps the issued client id when only the code was refused", async () => {
    await signIn(browser().open);
    script.token = { status: 400, body: { error: "invalid_grant" } };

    await rejection(signIn(browser().open));

    delete script.token;
    const next = browser();
    await signIn(next.open);
    expect(next.opened[0].searchParams.get("client_id")).toBe("oaiapp_1");
  });

  it("registers afresh after a saved client id fails, such as for another account", async () => {
    await signIn(browser().open);
    script.claims = { sub: "user-2" };

    const error = await rejection(signIn(browser().open));

    expect(error).toBeInstanceOf(SignInError);
    expect(error.message).toContain("different ChatGPT account");
    expect(posted.at(-1)?.path).toBe("/revoke");
    issuedClient = "oaiapp_2";
    const next = browser();
    expect((await signIn(next.open)).tokens.data).toEqual({
      clientId: "oaiapp_2",
    });
    expect(next.opened[0].searchParams.get("client_id")).toBe(
      "dynamic_agent_client",
    );
  });

  it("ignores a callback that does not hold its state", async () => {
    const { open } = browser();
    const result = await signIn(async (href) => {
      const redirect = new URL(new URL(href).searchParams.get("redirect_uri")!);
      expect((await fetch(`${redirect}?state=guessed&code=x`)).status).toBe(
        404,
      );
      expect((await fetch(new URL("/", redirect))).status).toBe(404);
      await open(href);
    });

    expect(result.tokens.accessToken).toBe("access-secret-1");
  });

  it("stops when the Learner declines, without exchanging anything", async () => {
    const error = await rejection(
      signIn(browser(() => ({ error: "access_denied", code: "" })).open),
    );

    expect(error.message).toContain("declined");
    expect(posted).toEqual([]);
  });

  it("closes its listener when cancelled, and after waiting too long", async () => {
    const abort = new AbortController();
    const waiting = browser(() => null);
    const cancelled = signIn(async (href) => {
      await waiting.open(href);
      abort.abort();
    }, abort.signal);
    await rejection(cancelled);

    const slow = browser(() => null);
    expect(
      (await rejection(signIn(slow.open, undefined, 20))).message,
    ).toContain("too long");

    for (const { opened } of [waiting, slow]) {
      await expect(
        fetch(opened[0].searchParams.get("redirect_uri")!),
      ).rejects.toThrow();
    }
  });

  it("refuses a plan it was not granted, and signs that sign-in out", async () => {
    script.scope = "openid profile";

    const error = await rejection(signIn(browser().open));

    expect(error.message).toContain("use your plan");
    expect(posted.at(-1)).toMatchObject({
      path: "/revoke",
      form: { token: "refresh-secret-1" },
    });
  });

  it.each([
    ["signed by another key", () => (script.key = stranger)],
    ["for another nonce", () => (script.claims = { nonce: "other" })],
    ["for another app", () => (script.claims = { aud: "oaiapp_other" })],
    [
      "from another issuer",
      () => (script.claims = { iss: "https://evil.example" }),
    ],
    ["already expired", () => (script.claims = { exp: 1 })],
  ])("refuses an ID token %s", async (_why, arrange) => {
    arrange();

    expect(await rejection(signIn(browser().open))).toBeInstanceOf(SignInError);
  });

  it("says only that it failed when the code cannot be exchanged", async () => {
    script.token = {
      status: 400,
      body: { error: "invalid_grant", error_description: CODE },
    };

    expect((await rejection(signIn(browser().open))).message).toBe(
      "ChatGPT could not finish the sign-in. Try again.",
    );
  });
});

describe("ChatGPT refresh and sign-out", () => {
  const tokens: SignInTokens = {
    accessToken: "access-secret-1",
    refreshToken: "refresh-secret-1",
    expiresAt: 0,
    data: { clientId: "oaiapp_1" },
  };

  it("exchanges the refresh token for a new pair", async () => {
    expect(await provider().refresh(tokens, { dataDir: dir })).toEqual({
      accessToken: "access-secret-2",
      refreshToken: "refresh-secret-2",
      expiresAt: time + HOUR,
      data: { clientId: "oaiapp_1" },
    });
    expect(posted[0].form).toEqual({
      grant_type: "refresh_token",
      client_id: "oaiapp_1",
      refresh_token: "refresh-secret-1",
      resource: "https://api.openai.com/v1",
    });
  });

  it.each([
    [{ error: "invalid_grant" }],
    [{ error: { code: "refresh_token_reused" } }],
    [{ error: { code: "refresh_token_expired" } }],
  ])("asks to sign in again after %j", async (body) => {
    script.token = { status: 400, body };

    expect(
      await rejection(provider().refresh(tokens, { dataDir: dir })),
    ).toBeInstanceOf(SignInExpiredError);
  });

  it("does not end the sign-in on a passing failure", async () => {
    script.token = { status: 503, body: { detail: "refresh-secret-1" } };

    expect(
      await rejection(provider().refresh(tokens, { dataDir: dir })),
    ).not.toBeInstanceOf(SignInExpiredError);
  });

  it("forgets a client id OpenAI no longer knows", async () => {
    await signIn(browser().open);
    script.token = { status: 401, body: { error: "invalid_client" } };

    await rejection(provider().refresh(tokens, { dataDir: dir }));

    expect(stateFile()).not.toContain("oaiapp_1");
  });

  it("waits until OpenAI allows a refresh", async () => {
    const early = {
      ...tokens,
      data: { clientId: "oaiapp_1", earliestRefreshAt: String(time + 1000) },
    };

    await expect(provider().refresh(early, { dataDir: dir })).rejects.toThrow(
      "not allow a refresh yet",
    );
    expect(posted).toEqual([]);
    time += 2000;
    await provider().refresh(early, { dataDir: dir });
    expect(posted).toHaveLength(1);
  });

  it("revokes the refresh token, trying again while OpenAI is failing", async () => {
    script.revokeStatus = [503, 200];

    await provider().revoke!(tokens, { dataDir: dir });

    expect(posted).toHaveLength(2);
    expect(posted[0].form).toEqual({
      client_id: "oaiapp_1",
      token: "refresh-secret-1",
      token_type_hint: "refresh_token",
    });
    script.revokeStatus = [503, 503, 503];
    await rejection(provider().revoke!(tokens, { dataDir: dir }));
  });
});

describe("ChatGPT with the shared vault", () => {
  it("stores the sign-in encrypted and lets only a fresh access token out", async () => {
    const safeStorage = {
      isEncryptionAvailable: () => true,
      encryptString: (text: string) =>
        Buffer.from([...Buffer.from(text)].map((byte) => byte ^ 0x5a)),
      decryptString: (buffer: Buffer) =>
        Buffer.from([...buffer].map((byte) => byte ^ 0x5a)).toString(),
    };
    const file = path.join(dir, "provider-secrets.json");
    const vault = createSignInVault({
      vault: createSecretVault({ safeStorage, file }),
      providers: [provider()],
      dataDir: dir,
      now: () => time,
    });
    const controller = createSignInController({
      vault,
      providers: [provider()],
      dataDir: dir,
      newId: () => "conn-1",
    });

    const reply = await controller.start("chatgpt", {
      openInBrowser: browser().open,
      showCode: vi.fn(),
    });

    expect(reply).toEqual({
      ok: true,
      signInId: "conn-1",
      account: "learner@example.com",
    });
    for (const secret of SECRETS)
      expect(fs.readFileSync(file, "utf8")).not.toContain(secret);
    expect(await vault.get("conn-1")).toMatchObject({
      ok: true,
      value: "access-secret-1",
    });
    time += HOUR;
    expect(await vault.get("conn-1")).toMatchObject({
      ok: true,
      value: "access-secret-2",
    });
    expect(posted.at(-1)?.form.refresh_token).toBe("refresh-secret-1");
  });
});

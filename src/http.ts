// One polite HTTP entry point for the whole server.
//
// Divar throttles with plain HTTP 429 (unlike Digikala's cookie challenge),
// and the details endpoint is far touchier than search. So this file runs
// two pacing lanes: a fast one for search, a slow one for details, plus a
// backoff that kicks in after a 429 on details.

import {
  BLOCKED_MSG,
  DETAILS_BACKOFF_MS,
  DIVAR_API,
  FETCH_TIMEOUT_MS,
  MAX_BLOCKED_WAIT_MS,
  MAX_RETRIES,
  MIN_GAP_DETAILS_MS,
  MIN_GAP_MS,
  RETRY_DELAY_MS,
  UA,
} from "./config.js";

// ------------------------------------------------------------- replay hook
//
// Recorded-upstream mode (DIVAR_FIXTURES) lives in fixtures.ts, which reads
// files and therefore imports node:fs. http.ts must stay portable - it is in
// the Workers import graph - so it never imports that module; fixtures.ts
// registers itself here at startup instead, and the hook stays null in
// production. Replay is for demos and shape checks only.
export interface ReplayHit {
  status: number;
  body: unknown;
}

export interface ReplayStore {
  find(method: string, path: string, body: unknown): ReplayHit | undefined;
}

let replayStore: ReplayStore | null = null;

export function setReplayStore(store: ReplayStore | null): void {
  replayStore = store;
}

// Tests stub fetch: no 2s waits in the suite (setter, since ESM live
// bindings are read-only to importers).
let testRetryDelay: number | null = null;
export function setRetryDelayForTests(ms: number | null): void {
  testRetryDelay = ms;
}
const retryDelay = (attempt: number) =>
  testRetryDelay ?? RETRY_DELAY_MS * (attempt + 1);

export class UpstreamError extends Error {
  kind: "blocked" | "http" | "network" | "usage";
  status?: number;
  retryAfterMs?: number;
  constructor(
    message: string,
    kind: UpstreamError["kind"],
    opts?: { status?: number; retryAfterMs?: number }
  ) {
    super(message);
    this.kind = kind;
    if (opts?.status !== undefined) this.status = opts.status;
    if (opts?.retryAfterMs !== undefined) this.retryAfterMs = opts.retryAfterMs;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Tests also skip pacing: 10 batched details x 2s gap would make one test
// take 20s+. Same setter pattern as retry delay.
let testGapMs: number | null = null;
export function setPacingForTests(ms: number | null): void {
  testGapMs = ms;
}

// Tests shrink the timeout so a hung-upstream case runs in milliseconds.
let testTimeoutMs: number | null = null;
export function setTimeoutForTests(ms: number | null): void {
  testTimeoutMs = ms;
}
export function getTimeoutForTests(): number {
  return testTimeoutMs ?? FETCH_TIMEOUT_MS;
}

// Serialized pacing per lane: every call waits its turn and then holds the
// slot, so parallel tool calls cannot produce a burst even if the agent
// fires many.
function makeLane(gapMs: number) {
  let nextSlot = 0;
  return async function pace(): Promise<void> {
    if (testGapMs !== null) return;
    const now = Date.now();
    const wait = Math.max(0, nextSlot - now);
    nextSlot = Math.max(now, nextSlot) + gapMs;
    if (wait > 0) await sleep(wait);
  };
}

const paceSearch = makeLane(MIN_GAP_MS);
const paceDetails = makeLane(MIN_GAP_DETAILS_MS);

function webHeaders(): Record<string, string> {
  return {
    "User-Agent": UA,
    Accept: "application/json",
    "Accept-Language": "fa-IR,fa;q=0.9,en;q=0.8",
    "Content-Type": "application/json",
    Origin: "https://divar.ir",
    Referer: "https://divar.ir/",
  };
}

// Divar hands back an HTML block page with a 200 when it dislikes you.
function looksLikeHtml(text: string): boolean {
  return /^\s*<(!doctype|html)/i.test(text);
}
export interface CallOpts {
  lane?: "search" | "details";
}

async function rawCall(
  method: "GET" | "POST",
  path: string,
  body: unknown,
  lane: "search" | "details"
): Promise<Response> {
  // Recorded-upstream mode (DIVAR_FIXTURES env): replay a fixture instead of
  // touching the network. Check it before pacing: an offline replay should
  // not pay the real network's 800 ms / 2 s lane delays.
  const hit = replayStore?.find(method, path, body);
  if (hit) {
    return new Response(JSON.stringify(hit.body), {
      status: hit.status,
      headers: { "content-type": "application/json" },
    });
  }
  const pace = lane === "details" ? paceDetails : paceSearch;
  await pace();
  // A path with no fixture falls through to the real network on purpose:
  // silently faking a miss would lie during a demo.
  const init: RequestInit = {
    method,
    headers: webHeaders(),
    // A hung upstream must fail, not freeze the tool. AbortSignal.timeout
    // raises a TimeoutError that divarCall reports as a retryable network
    // error. (Node 17.3+/undici and Workers both support it.)
    signal: AbortSignal.timeout(getTimeoutForTests()),
  };
  if (body !== undefined) init.body = JSON.stringify(body);
  return fetch(`${DIVAR_API}${path}`, init);
}

// Free the socket/stream of a response we are not going to read (429, 5xx,
// 401/403/404, ...). Without this undici keeps the connection busy until the
// body arrives and retries pile up on dead connections.
async function discardBody(res: Response): Promise<void> {
  try {
    await res.body?.cancel();
  } catch {
    /* best effort */
  }
}

// Retry-After may be delta-seconds or an HTTP date; negative/invalid values
// are ignored (0), never turned into a negative sleep or an instant retry.
function retryAfterMsOf(header: string | null): number {
  const raw = (header ?? "").trim();
  if (!raw) return 0;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return seconds > 0 ? seconds * 1000 : 0;
  const date = Date.parse(raw);
  return Number.isFinite(date) ? Math.max(0, date - Date.now()) : 0;
}

async function readJson(res: Response, path: string): Promise<any> {
  const text = await res.text();
  if (looksLikeHtml(text)) {
    throw new UpstreamError(
      "Divar answered with an HTML page instead of JSON (bot check). Wait a minute and retry with a narrower query.",
      "blocked",
      { status: res.status }
    );
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new UpstreamError(
      `Divar returned a body that is not JSON for ${path}. This usually means the endpoint changed - tell the server owner to run 'npm run probe'.`,
      "http"
    );
  }
}

export async function divarCall(
  method: "GET" | "POST",
  path: string,
  body?: unknown,
  opts: CallOpts = {}
): Promise<any> {
  const lane = opts.lane ?? (path.includes("posts-v2") ? "details" : "search");
  let lastError: UpstreamError | null = null;
  // Wall-clock spent waiting out throttles in this call (see MAX_BLOCKED_WAIT_MS).
  let blockedWaited = 0;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    let res: Response;
    try {
      res = await rawCall(method, path, body, lane);
    } catch (err) {
      lastError = new UpstreamError(
        `Could not reach Divar (${err instanceof Error ? err.message : String(err)}). ` +
          "Check this machine's internet access, then retry.",
        "network"
      );
      // No sleep after the last attempt: it would only delay the throw the
      // caller is waiting for (up to 8s of dead time before a plain failure).
      if (attempt < MAX_RETRIES) await sleep(retryDelay(attempt));
      continue;
    }

    if (res.status === 429) {
      await discardBody(res);
      const retryAfterMs = retryAfterMsOf(res.headers.get("retry-after"));
      // The details lane backs off hard (Divar 429s fast there); tests shrink
      // it through the same setter the other delays use.
      const laneWait = lane === "details" ? (testRetryDelay ?? DETAILS_BACKOFF_MS) : retryDelay(attempt);
      const wait = retryAfterMs || laneWait;
      lastError = new UpstreamError(BLOCKED_MSG, "blocked", { status: 429, retryAfterMs: wait });
      // A single call must not sleep through the whole throttle window: past
      // the budget the throttle message IS the answer and the agent decides.
      // No sleep after the final attempt either - there is no retry to wait for.
      if (attempt >= MAX_RETRIES || blockedWaited + wait > MAX_BLOCKED_WAIT_MS) throw lastError;
      blockedWaited += wait;
      await sleep(wait);
      continue;
    }

    if (res.status === 401) {
      await discardBody(res);
      throw new UpstreamError(
        "Divar needs a login for that (401). This server never logs in - open the ad URL on divar.ir instead.",
        "http",
        { status: 401 }
      );
    }

    if (res.status === 403) {
      // 403 is a shape problem (wrong endpoint / wrong request shape / RBAC),
      // not a mood problem: retrying cannot heal it and only burns seconds.
      // Fail on the first attempt, with the probe hint the operator needs.
      await discardBody(res);
      throw new UpstreamError(
        "Divar refused that path (403). The endpoint or request shape is probably wrong - tell the server owner to run 'npm run probe'.",
        "blocked",
        { status: 403 }
      );
    }

    if (res.status >= 500) {
      await discardBody(res);
      lastError = new UpstreamError(
        `Divar returned HTTP ${res.status}. That is on their side - retry in a moment.`,
        "http",
        { status: res.status }
      );
      if (attempt < MAX_RETRIES) await sleep(retryDelay(attempt));
      continue;
    }

    if (res.status === 404) {
      await discardBody(res);
      throw new UpstreamError(
        `Not found upstream (404) for ${path}. The token is probably wrong or the ad is sold - search again.`,
        "http",
        { status: 404 }
      );
    }

    if (!res.ok) {
      await discardBody(res);
      throw new UpstreamError(
        `Divar rejected the request with HTTP ${res.status}. Rephrase or narrow the query, and do not repeat it as-is.`,
        "http",
        { status: res.status }
      );
    }

    try {
      return await readJson(res, path);
    } catch (err) {
      // readJson's own UpstreamErrors (HTML block page, a changed JSON shape)
      // are the answer and are not retried. A timeout or dropped connection
      // while reading the body is a network failure like any other and gets
      // the same retry budget as a failed connect.
      if (err instanceof UpstreamError) throw err;
      lastError = new UpstreamError(
        `Could not read Divar's response (${err instanceof Error ? err.message : String(err)}). ` +
          "Check this machine's internet access, then retry.",
        "network"
      );
      if (attempt < MAX_RETRIES) await sleep(retryDelay(attempt));
      continue;
    }
  }

  throw lastError ?? new UpstreamError("Divar request failed for an unknown reason.", "network");
}


// Recorded-upstream mode: set DIVAR_FIXTURES to a JSON file (or directory of
// them) recorded with `npm run fixtures:record`, and every divarCall replays
// the matching fixture instead of touching the network.
//
// Purpose: full-offline demos and shape-drift checks. This is the only module
// in the repo that reads files, and it keeps that to itself: http.ts exposes a
// replay HOOK and this module plugs into it (setReplayStore), so the Workers
// import graph - worker.ts -> server.ts -> tools.ts -> http.ts - never reaches
// node:fs. Only the Node entrypoint (index.ts) calls initFixtures().
//
// Fixture matching is by request identity: METHOD + path, and for body-carrying
// POST endpoints (the postlist search) the exact canonical request body. The
// recorded RESPONSE lives in `body`; the request that produced it is stored in
// `request` with its `requestHash` so replay and the live drift check both send
// the same body back.
//
// File format:
// { version, recordedAt, entries: [{ method, path, request?, requestHash?, status, body, shape }] }

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { shapeOf } from "./shape.js";
import { setReplayStore } from "./http.js";

export interface FixtureEntry {
  method: "GET" | "POST";
  path: string;
  // The POST request body that produced this recording (postlist searches).
  request?: unknown;
  // Stable hash of `request`; computed at record time and checked on match.
  requestHash?: string;
  status: number;
  // The recorded RESPONSE body.
  body: unknown;
  shape: string; // structural fingerprint at record time, compared by drift check
}

export interface FixtureFile {
  version: 1;
  recordedAt: string;
  entries: FixtureEntry[];
}

// Canonical JSON: object keys sorted, undefined properties dropped. Two bodies
// with the same search terms produce the same string no matter how the caller
// built the object.
function canonical(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(obj[k])}`).join(",")}}`;
}

/** Stable identity of a search request body, used as the fixture key. */
export function requestIdentity(body: unknown): string {
  return createHash("sha256").update(canonical(body ?? null)).digest("hex").slice(0, 32);
}

function isSearchPost(method: string, path: string): boolean {
  return method === "POST" && path.includes("/postlist/");
}

function loadFixtureFile(path: string): FixtureFile {
  const raw = JSON.parse(readFileSync(path, "utf8"));
  if (raw?.version !== 1 || !Array.isArray(raw?.entries)) {
    throw new Error(`Fixture file ${path} is not a v1 fixture (run 'npm run fixtures:record')`);
  }
  return raw as FixtureFile;
}

function collectFiles(target: string): string[] {
  const abs = isAbsolute(target) ? target : resolve(target);
  if (statSync(abs).isDirectory()) {
    return readdirSync(abs)
      .filter((f) => f.endsWith(".json"))
      .map((f) => join(abs, f));
  }
  return [abs];
}

export class FixtureStore {
  private readonly byKey = new Map<string, FixtureEntry>();
  readonly source: string;

  constructor(source: string) {
    this.source = source;
    for (const file of collectFiles(source)) {
      const fx = loadFixtureFile(file);
      for (const e of fx.entries) {
        let key: string;
        if (isSearchPost(e.method, e.path)) {
          const hash =
            e.requestHash ?? (e.request !== undefined ? requestIdentity(e.request) : null);
          if (!hash) {
            throw new Error(
              `Fixture ${file} has a search entry without request/requestHash - re-record it with 'npm run fixtures:record'`
            );
          }
          key = `POST ${e.path} ${hash}`;
        } else {
          key = `${e.method} ${e.path}`;
        }
        this.byKey.set(key, e);
      }
    }
  }

  find(method: string, path: string, body: unknown): FixtureEntry | undefined {
    const key = isSearchPost(method, path)
      ? `POST ${path} ${requestIdentity(body)}`
      : `${method} ${path}`;
    return this.byKey.get(key);
  }

  get size(): number {
    return this.byKey.size;
  }
}

// The active store. `initFixtures()` is called exactly once from the Node
// entrypoint when DIVAR_FIXTURES is set; it stays null otherwise.
let active: FixtureStore | null = null;

export function getFixtureStore(): FixtureStore | null {
  return active;
}

// Loads the recordings and arms the replay hook in http.ts.
export function initFixtures(): FixtureStore | null {
  const target = process.env.DIVAR_FIXTURES;
  if (!target) return null;
  active = new FixtureStore(target);
  setReplayStore(active);
  console.error(`divar-mcp fixtures: ${active.size} recorded responses from ${active.source}`);
  return active;
}

// Test hook: mode is process-wide, so the suite disarms it between cases.
export function resetFixturesForTests(): void {
  active = null;
  setReplayStore(null);
}

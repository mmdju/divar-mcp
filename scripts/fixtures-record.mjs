// Records live Divar responses into a fixture file for offline demos and
// shape-drift checks. Run: npm run fixtures:record [-- out.json]
// Read-only traffic only: the calls below mirror the cheap, stable endpoints
// the shape check re-runs. Output goes to fixtures/ unless a path is given.
import { mkdirSync, writeFileSync } from "node:fs";
import { shapeOf } from "../dist/shape.js";
import { divarCall } from "../dist/http.js";
import { requestIdentity } from "../dist/fixtures.js";

const OUT = process.argv[2] || "fixtures/divar-live.json";

const SEARCH_BODY = {
  city_ids: ["1"],
  search_data: {
    form_data: { data: { category: { str: { value: "light" } } } },
    query: "پراید",
  },
  pagination_data: { "@type": "type.googleapis.com/post_list.PaginationData", page: 1 },
};

const CALLS = [
  { method: "GET", path: "/v8/places/cities/1/districts", body: undefined },
  { method: "POST", path: "/v8/postlist/w/search", body: SEARCH_BODY },
];

const entries = [];
for (const call of CALLS) {
  const body = await divarCall(call.method, call.path, call.body, { lane: "search" });
  const entry = {
    method: call.method,
    path: call.path,
    status: 200,
    body,
    shape: shapeOf(body),
  };
  // Search replays match the exact request body; store it next to the
  // response so both the replay and the live shape check send the same call.
  if (call.method === "POST" && call.body !== undefined) {
    entry.request = call.body;
    entry.requestHash = requestIdentity(call.body);
  }
  entries.push(entry);
  console.error(`recorded ${call.method} ${call.path} (${JSON.stringify(body).length} bytes)`);
}

const file = {
  version: 1,
  recordedAt: new Date().toISOString(),
  entries,
};

mkdirSync("fixtures", { recursive: true });
writeFileSync(OUT, JSON.stringify(file, null, 2) + "\n");
console.log(`FIXTURES-DONE ${OUT} (${entries.length} entries)`);

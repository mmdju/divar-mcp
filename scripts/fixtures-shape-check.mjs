// Shape-drift check: re-runs the recorded calls LIVE and compares structural
// fingerprints against the fixture file. Exit 1 = Divar changed its response
// shape -> re-run the probe, then re-record fixtures; do NOT silently adapt
// the projection layer. Run: npm run fixtures:check [file.json]
import { existsSync, readFileSync } from "node:fs";
import { shapeOf } from "../dist/shape.js";
import { divarCall } from "../dist/http.js";

const FILE = process.argv[2] || "fixtures/divar-live.json";
if (!existsSync(FILE)) {
  console.log(`no fixture file at ${FILE} - run 'npm run fixtures:record' first`);
  process.exit(0);
}

const fx = JSON.parse(readFileSync(FILE, "utf8"));
if (fx.version !== 1) {
  console.error(`unknown fixture version ${fx.version}`);
  process.exit(1);
}

let pass = 0;
let fail = 0;
for (const entry of fx.entries) {
  try {
    if (entry.method === "POST" && entry.request === undefined) {
      throw new Error("fixture entry has no request body - re-record it with 'npm run fixtures:record'");
    }
    // entry.body is the recorded RESPONSE; the request that produced it is
    // entry.request (present on search recordings) - sending entry.body back
    // as the request would replay a response-shaped body.
    const live = await divarCall(entry.method, entry.path, entry.request, { lane: "search" });
    const liveShape = shapeOf(live);
    if (liveShape === entry.shape) {
      pass++;
      console.log(`PASS  ${entry.method} ${entry.path}`);
    } else {
      fail++;
      // Show the diverging skeleton lines, not the payloads.
      const a = JSON.stringify(JSON.parse(entry.shape), null, 1).split("\n");
      const b = JSON.stringify(JSON.parse(liveShape), null, 1).split("\n");
      const diffs = a.findIndex((l, i) => b[i] !== l);
      console.log(`FAIL  ${entry.method} ${entry.path} - shape drifted (first diff at line ${diffs + 1})`);
      console.log("  recorded:", a.slice(Math.max(0, diffs - 1), diffs + 3).join(" "));
      console.log("  live:    ", b.slice(Math.max(0, diffs - 1), diffs + 3).join(" "));
    }
  } catch (err) {
    fail++;
    console.log(`ERROR ${entry.method} ${entry.path}: ${err.message}`);
  }
}

console.log(`SHAPE-CHECK pass=${pass} fail=${fail}`);
process.exit(fail > 0 ? 1 : 0);

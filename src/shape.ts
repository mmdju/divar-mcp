// Structural fingerprint of a Divar API response: the skeleton (keys,
// section names, widget types, list shapes) with all leaf values replaced
// by their type names. Comparing fingerprints - not payloads - means the
// check answers "did Divar change its response SHAPE?" instead of the much
// weaker "is the server alive?". A red shape check means: re-run the probe,
// then re-record fixtures - never silently adapt the projection layer.

function fingerprint(value: unknown, depth = 0): unknown {
  // Deep payloads still terminate: past this depth we only assert "stuff".
  if (depth > 24) return "…";
  if (value === null) return "null";
  switch (typeof value) {
    case "string":
      return "string";
    case "number":
      return Number.isInteger(value) ? "integer" : "number";
    case "boolean":
      return "boolean";
    case "undefined":
      return "undefined";
    case "object":
      break;
    default:
      return typeof value;
  }
  if (Array.isArray(value)) {
    // One representative element keeps the fingerprint stable when only the
    // row COUNT changes (search results legitimately vary page to page).
    return { array: value.length ? [fingerprint(value[0], depth + 1)] : [] };
  }
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(value).sort()) {
    out[k] = fingerprint((value as Record<string, unknown>)[k], depth + 1);
  }
  return out;
}

export function shapeOf(payload: unknown): string {
  return JSON.stringify(fingerprint(payload));
}

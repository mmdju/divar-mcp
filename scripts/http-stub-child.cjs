// Preloaded (node --require) inside the http.test.mjs child process ONLY.
// CJS is required: --require cannot load ESM on Node 20.
// Intercepts fetches to api.divar.ir so the real-HTTP tests stay offline;
// anything else (loopback MCP traffic) passes straight through.
const REAL_FETCH = globalThis.fetch;

const JSON_HEADERS = { "content-type": "application/json" };

// A marker row the real API would never return: if a test sees token
// "stubbedTok1", interception is proven, not assumed.
const STUBBED_PAGE = {
  list_widgets: [
    {
      widget_type: "POST_ROW",
      data: {
        title: "stubbed marker row",
        token: "stubbedTok1",
        middle_description_text: "۱۰۰,۰۰۰ تومان",
        top_description_text: "",
        image_count: 1,
      },
    },
  ],
  pagination: {},
};

const EMPTY_PAGE = { list_widgets: [], pagination: {} };

function divarReply(body) {
  return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: JSON_HEADERS }));
}

globalThis.fetch = (u, init) => {
  const url = String(u);
  if (url.startsWith("https://api.divar.ir/v8/postlist/w/search")) {
    let body = {};
    try {
      body = JSON.parse((init && init.body) || "{}") || {};
    } catch {
      body = {};
    }
    const query = (body.search_data && body.search_data.query) || "";
    // Marker for the interception-proof test; empty page otherwise.
    return divarReply(query.includes("marker-http-probe") ? STUBBED_PAGE : EMPTY_PAGE);
  }
  if (url.startsWith("https://api.divar.ir/v8/places/cities/") && url.includes("/districts")) {
    return divarReply({ districts: [] });
  }
  if (url.startsWith("https://api.divar.ir/v8/posts-v2/web/")) {
    return divarReply({ sections: [] });
  }
  if (url.startsWith("https://api.divar.ir/")) {
    return divarReply({});
  }
  if (url.startsWith("https://open-api.divar.ir/")) {
    return divarReply({ brand_models: [] });
  }
  return REAL_FETCH(u, init);
};

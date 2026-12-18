// The Persian landing page served by worker.ts (GET /) and by index.ts --http.
// One owner, so the two transports cannot drift apart in what they show.
// Generated from ../landing/divar-landing-preview.html - edit that file, then run: node scripts/gen-landing.mjs
 export const LANDING = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Divar MCP</title>
<link rel="canonical" href="https://divar-mcp.mmdju2.workers.dev/">
<meta name="robots" content="index, follow">
<meta name="keywords" content="دیوار MCP, Divar MCP, MCP سرور دیوار, اتصال دیوار به هوش مصنوعی, قیمت دیوار, جستجوی دیوار">
<meta property="og:locale" content="fa_IR">
<meta property="og:locale:alternate" content="en_US">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Divar MCP">
<link rel="manifest" href='data:application/manifest+json,%7B%22name%22%3A%22Divar%20MCP%22%2C%22short_name%22%3A%22Divar%20MCP%22%2C%22display%22%3A%22standalone%22%2C%22dir%22%3A%22rtl%22%2C%22lang%22%3A%22fa%22%2C%22start_url%22%3A%22.%22%2C%22background_color%22%3A%22%23e9e9ef%22%2C%22theme_color%22%3A%22%23e9e9ef%22%7D'>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"WebSite","name":"Divar MCP","alternateName":"دیوار MCP","url":"https://divar-mcp.mmdju2.workers.dev/","description":"پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.","inLanguage":["fa","en"]}
</script>
<meta name="description" content="پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.">
<meta name="theme-color" id="tcm" content="#e9e9ef">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Divar MCP">
<meta property="og:title" content="Divar MCP">
<meta property="og:description" content="پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.">
<meta property="og:url" content="https://divar-mcp.mmdju2.workers.dev/">
<meta property="og:image" content="https://divar-mcp.mmdju2.workers.dev/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Divar MCP">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Divar MCP">
<meta name="twitter:description" content="پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.">
<meta name="twitter:image" content="https://divar-mcp.mmdju2.workers.dev/og.png">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23ffffff'/%3E%3Crect x='1.5' y='1.5' width='61' height='61' rx='14.5' fill='none' stroke='%23e4e4e9' stroke-width='3'/%3E%3Ctext x='32' y='44' font-family='Arial,sans-serif' font-size='36' font-weight='bold' text-anchor='middle' fill='%23e4002b'%3ED%3C/text%3E%3C/svg%3E">
<link rel="icon" type="image/svg+xml" media="(prefers-color-scheme: dark)" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23101014'/%3E%3Crect x='1.5' y='1.5' width='61' height='61' rx='14.5' fill='none' stroke='%233a3a42' stroke-width='3'/%3E%3Ctext x='32' y='44' font-family='Arial,sans-serif' font-size='36' font-weight='bold' text-anchor='middle' fill='%23ff5c7a'%3ED%3C/text%3E%3C/svg%3E">
<link rel="apple-touch-icon" href="https://raw.githubusercontent.com/mmdju/divar-mcp/main/assets/divar-mcp.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700;800&family=Nunito:wght@900&display=swap" rel="stylesheet">
<style>
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 400; font-display: swap;
    src: url("/vazirmatn-400.woff2") format("woff2");
  }
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 500; font-display: swap;
    src: url("/vazirmatn-500.woff2") format("woff2");
  }
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 700; font-display: swap;
    src: url("/vazirmatn-700.woff2") format("woff2");
  }
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 800; font-display: swap;
    src: url("/vazirmatn-800.woff2") format("woff2");
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body { height: 100%; }
  body {
    margin: 0; display: flex; align-items: center; justify-content: center;
    font-family: "Vazirmatn", system-ui, -apple-system, sans-serif;
    color: #1d1d1f; line-height: 2; padding: 20px; overflow: hidden;
    background-color: #e9e9ef;
    background-image: radial-gradient(1100px 520px at 50% -8%, #ffffff 0%, rgba(255,255,255,0) 55%), radial-gradient(900px 700px at 50% 115%, rgba(30,30,40,.10) 0%, rgba(30,30,40,0) 55%);
  }
  main { text-align: center; max-width: 560px; position: relative; z-index: 2; }
  h1 {
    font-size: 64px; font-weight: 800; margin: 0; line-height: 1.4; letter-spacing: 0;
    direction: ltr; color: #1d1d1f;
    font-family: "Outfit", "Vazirmatn", system-ui, sans-serif;
  }
  h1 span { display: inline-block; animation: enter .8s ease both; animation-delay: calc(var(--i) * .08s); }
  @keyframes enter { from { opacity: 0; filter: blur(10px); } to { opacity: 1; filter: blur(0); } }
  h1.shimmer {
    background: linear-gradient(110deg,#1d1d1f 40%,#e11d48 48%,#fecdd3 50%,#e11d48 52%,#1d1d1f 60%);
    background-size: 250% auto;
    -webkit-background-clip: text; background-clip: text; color: transparent;
    background-position: calc((1 - var(--sw, 0)) * 100%) center;
  }
  h1.shimmer span { animation: none; }
  @keyframes rise { to { opacity: 1; transform: none; } }
  .sub { color: #1d1d1f; font-size: 16px; font-weight: 600; margin: 2px 0 0; min-height: 2em; white-space: nowrap; opacity: 0; animation: rise .9s cubic-bezier(.2,.7,.2,1) .35s forwards; transition: opacity .45s ease; text-shadow: 0 0 22px #e9e9ef, 0 0 10px #e9e9ef, 0 0 3px #e9e9ef, 0 1px 4px #e9e9ef, 0 2px 4px rgba(0,0,0,.18); }
  .btns { opacity: 0; animation: rise .9s cubic-bezier(.2,.7,.2,1) .55s forwards; }
  #fdot { position: fixed; left: 0; top: 0; width: 10px; height: 10px; border-radius: 50%; pointer-events: none; z-index: 3; opacity: 0; background: #1d1d1f; box-shadow: 0 2px 10px rgba(0,0,0,.3); }
  body.follow-on #fdot { opacity: 1; }
  #bg { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0; pointer-events: none; }
  .vignette { position: fixed; inset: 0; z-index: 1; pointer-events: none; background: radial-gradient(ellipse at center, transparent 46%, rgba(20,20,30,.20) 100%); }
  @media (prefers-reduced-motion: reduce) {
    h1, .sub, .btns, .stats, .note { opacity: 1; animation: none; transform: none; transition: none; }
    .qr-ov, .qr-card { transition: none; }
    h1 span { animation: none; }
    .btns a::after { animation: none; transform: translateX(-130%) skewX(-16deg); }
    .dot.wait { animation: none; opacity: 1; }
    #fdot { display: none; }
  }
  .btns { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 22px; }
  .btns a {
    font-size: 15px; font-weight: 600; text-decoration: none;
    border-radius: 999px; padding: 11px 32px;
    display: inline-flex; align-items: center; justify-content: center; gap: 9px;
    line-height: 1.6; position: relative; overflow: hidden;
  }
  .btns a::after {
    content: ""; position: absolute; top: -40%; bottom: -40%; left: 0; width: 46%;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,.9), transparent);
    transform: translateX(-130%) skewX(-16deg);
    pointer-events: none;
  }
  .btns a:hover::after { animation: chrome .75s cubic-bezier(.3,.8,.4,1) forwards; }
  @keyframes chrome { to { transform: translateX(560%) skewX(-16deg); } }
  @keyframes jelly {
    0% { transform: scale(1,1); } 25% { transform: scale(1.15,.85); }
    45% { transform: scale(.92,1.1); } 65% { transform: scale(1.03,.97); }
    100% { transform: scale(1,1); }
  }
  .btns svg { display: block; flex: none; }
  .btns .dot { flex: none; }
  .btns a:focus-visible { outline: 2px solid #e4002b; outline-offset: 2px; }
  .btns .go, .btns .mid, .btns .tg, .btns .health {
    background: linear-gradient(100deg, rgba(255,255,255,.5) 20%, rgba(255,255,255,.88) 40%, rgba(255,255,255,.5) 60%);
    background-size: 240% 100%; background-position: 72% 0;
    -webkit-backdrop-filter: blur(14px) saturate(160%);
    backdrop-filter: blur(14px) saturate(160%);
    border: 1px solid rgba(255,255,255,.9);
    box-shadow: 0 2px 10px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.8);
    transition: background-position .65s ease, transform .25s cubic-bezier(.34,1.56,.64,1), box-shadow .25s ease;
  }
  .btns .go { color: #1c2128; }
  .btns .mid { color: #000; }
  .btns .go:hover, .btns .mid:hover, .btns .tg:hover, .btns .health:hover { background-position: 18% 0; transform: translateY(-2px) scale(1.02); box-shadow: 0 12px 28px rgba(0,0,0,.10), 0 0 16px rgba(228,0,43,.20), inset 0 1px 0 rgba(255,255,255,.8); }
  .btns .go svg { width: 19px; height: 19px; fill: #e4002b; }
  .btns .mid svg { width: 15px; height: 15px; fill: #e4002b; }
  .btns .tg svg { width: 17px; height: 17px; fill: #e4002b; flex: none; transform: translateY(-1px); }
  .btns .tg { color: #000; }
  .btns .health {
    font-weight: 500; color: #6e6e73;
  }
  .btns .health svg.dot-ico { width: 15px; height: 15px; fill: #e4002b; flex: none; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #c7c7cc; flex: none; }
  .dot.wait { animation: blinkdot 1s ease-in-out infinite; }
  .dot.bad { background: #d70015; }
  @keyframes blinkdot { 50% { opacity: .25; } }
  .dot.on { background: #1d8127; position: relative; }
  .dot.on::after { content: ""; position: absolute; inset: -4px; border-radius: 50%; border: 2px solid rgba(29,129,39,.6); animation: ping 1.8s ease-out infinite; }
  @keyframes ping { from { transform: scale(.5); opacity: 1; } to { transform: scale(1.4); opacity: 0; } }
  .stats { color: #b3b3b9; font-size: 12px; font-weight: 400; margin: 18px 0 0; opacity: 0; animation: rise 1s ease 1s forwards; }
  .note { position: fixed; bottom: 12px; left: 0; right: 0; margin: 0; padding: 0 16px; text-align: center; font-size: 11px; font-weight: 400; color: #c8c8ce; opacity: 0; animation: rise 1s ease 1.2s forwards; pointer-events: none; }
  .note a { color: inherit; pointer-events: auto; text-decoration: none; }
  .note a:hover { text-decoration: underline; }
  .statsbox { margin: 22px auto 0; max-width: 560px; padding: 6px 0 2px; opacity: 0; animation: rise 1s ease 1.1s forwards; }
  .statsbox h2 { font-size: 12px; font-weight: 700; color: #6e6e73; margin: 0 0 10px; text-align: center; }
  .statsgrid { display: flex; align-items: stretch; padding: 14px 16px; border-radius: 24px; background: rgba(255,255,255,.65); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.8); }
  .stat { flex: 1; display: flex; align-items: center; gap: 8px; padding: 0 8px; border-radius: 14px; text-decoration: none; color: inherit; transition: transform .15s ease, box-shadow .15s ease, background .15s ease; }
  .stat:hover { animation: jelly .6s ease; transform: translateY(-1px); background: rgba(255,255,255,.55); box-shadow: 0 8px 22px rgba(0,0,0,.08), 0 0 16px rgba(228,0,43,.18); }
  .stat + .stat { border-inline-start: 1px solid rgba(0,0,0,.08); }
  .stat svg { width: 17px; height: 17px; fill: #e4002b; flex: none; }
  .stat .txt { display: flex; flex-direction: column; line-height: 1.3; min-width: 0; }
  .stat .v { font-family: "Outfit", system-ui, sans-serif; font-size: 18px; font-weight: 800; direction: ltr; white-space: nowrap; }
  .stat .k { font-size: 10.5px; font-weight: 400; color: #6e6e73; white-space: nowrap; }
  .xpair { display: flex; align-items: center; gap: 8px; direction: ltr; }
  .xp { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.2; }
  .xp b { font-family: "Outfit", system-ui, sans-serif; font-size: 18px; font-weight: 800; }
  .xp small { font-family: "Vazirmatn", system-ui, sans-serif; font-size: 10px; font-weight: 400; color: #6e6e73; }
  .xdot { font-family: "Outfit", system-ui, sans-serif; opacity: .35; }
  body.dark .statsbox h2 { color: #98989f; }
  body.dark .statsgrid { background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); box-shadow: 0 2px 10px rgba(0,0,0,.3), inset 0 1px 0 rgba(255,255,255,.08); }
  body.dark .stat:hover { background: rgba(28,28,32,.5); box-shadow: 0 8px 22px rgba(0,0,0,.4), 0 0 20px rgba(228,0,43,.30); }
  body.dark .stat + .stat { border-inline-start-color: rgba(255,255,255,.10); }
  body.dark .stat svg { fill: DARK228,0,43; }
  body.dark .stat .k, body.dark .xp small { color: #98989f; }
  .qr-ov { position: fixed; inset: 0; z-index: 9; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(0,0,0,.25); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); opacity: 0; pointer-events: none; transition: opacity .2s ease; }
  .qr-ov.open { opacity: 1; pointer-events: auto; }
  .qr-card { background: rgba(255,255,255,.85); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 12px 40px rgba(0,0,0,.18), inset 0 1px 0 rgba(255,255,255,.8); border-radius: 22px; padding: 20px 20px 16px; text-align: center; max-width: 300px; width: 100%; transform: scale(.95); transition: transform .2s ease; }
  .qr-ov.open .qr-card { transform: scale(1); }
  .qr-card svg.qr { width: 200px; height: 200px; display: block; margin: 0 auto; border-radius: 12px; background: #fff; padding: 10px; shape-rendering: crispEdges; }
  .qr-card h2 { font-size: 15px; font-weight: 700; margin: 12px 0 2px; }
  .qr-card p { font-size: 12px; font-weight: 400; color: #6e6e73; margin: 0 0 12px; direction: ltr; }
  .qr-card .row { display: flex; gap: 8px; justify-content: center; }
  .qr-card button { font-family: inherit; font-size: 12px; font-weight: 500; color: #1c2128; background: rgba(255,255,255,.65); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.06); border-radius: 999px; padding: 6px 16px; cursor: pointer; }
  body.dark .qr-card { background: rgba(28,28,32,.9); border-color: rgba(255,255,255,.12); box-shadow: 0 12px 40px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.08); color: #f5f5f7; }
  body.dark .qr-card p { color: #98989f; }
  body.dark .qr-card button { color: #f5f5f7; background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); }
  .btns .go-wrap { position: relative; display: inline-flex; }
  .btns .go-wrap .go { flex: 1; }
  .btns .go-wrap .stars { position: absolute; top: -10px; inset-inline-start: -6px; font-size: 11px; font-weight: 700; color: #1c2128; font-family: "Outfit", system-ui, sans-serif; background: #fff; border: 1px solid rgba(0,0,0,.08); box-shadow: 0 2px 8px rgba(0,0,0,.10); border-radius: 999px; padding: 0 9px; direction: ltr; line-height: 1.8; white-space: nowrap; pointer-events: none; }
  .btns .go-wrap .stars:empty { display: none; }
  body.dark .btns .go-wrap .stars { color: #f5f5f7; background: #1c1c20; border-color: rgba(255,255,255,.14); box-shadow: 0 2px 8px rgba(0,0,0,.4); }
  .topbar { position: fixed; top: 14px; left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: center; z-index: 5; opacity: 0; animation: rise 1s ease .8s forwards; }
  .top-actions { display: flex; gap: 8px; }
  .topbar button { font-family: inherit; font-size: 12px; font-weight: 500; color: #1c2128; background: rgba(255,255,255,.65); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.06); border-radius: 999px; padding: 6px 16px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: transform .15s ease, box-shadow .15s ease; }
  .topbar button:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(0,0,0,.10); }
  .topbar button svg { width: 14px; height: 14px; fill: currentColor; display: block; }
  body { transition: background-color .3s ease, color .3s ease; }
  html[lang="en"] body { font-family: "Outfit", "Vazirmatn", system-ui, sans-serif; }
  html[lang="en"] .sub, html[lang="en"] .btns a, html[lang="en"] .topbar button { letter-spacing: .01em; }
  body.dark { background-color: #101014; color: #f5f5f7; background-image: radial-gradient(1100px 520px at 50% -8%, rgba(255,255,255,.07) 0%, rgba(255,255,255,0) 60%), radial-gradient(900px 700px at 50% 115%, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 55%); }
  body.dark .vignette { background: radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,.55) 100%); }
  body.dark h1 { color: #e4002b; }
  body.dark h1.shimmer { background: linear-gradient(110deg,#f5f5f7 40%,#e11d48 48%,#fecdd3 50%,#e11d48 52%,#f5f5f7 60%); background-size: 250% auto; -webkit-background-clip: text; background-clip: text; color: transparent; background-position: calc((1 - var(--sw, 0)) * 100%) center; }
  body.dark .sub { color: #f5f5f7; text-shadow: 0 0 18px #101014, 0 0 6px #101014, 0 0 2px #101014, 0 1px 3px #101014, 0 1px 2px rgba(0,0,0,.6); }
  body.dark .btns .go, body.dark .btns .mid, body.dark .btns .tg, body.dark .btns .health { color: #f5f5f7; background: linear-gradient(100deg, rgba(38,38,44,.6) 20%, rgba(72,72,82,.85) 40%, rgba(38,38,44,.6) 60%); background-size: 240% 100%; background-position: 72% 0; border-color: rgba(255,255,255,.12); box-shadow: 0 2px 10px rgba(0,0,0,.3), inset 0 1px 0 rgba(255,255,255,.08); }
  body.dark .btns .go:hover, body.dark .btns .mid:hover, body.dark .btns .tg:hover, body.dark .btns .health:hover { background-position: 18% 0; box-shadow: 0 12px 28px rgba(0,0,0,.4), 0 0 20px rgba(228,0,43,.35), inset 0 1px 0 rgba(255,255,255,.08); }
  body.dark .btns .go svg, body.dark .btns .mid svg, body.dark .btns .tg svg, body.dark .btns .health svg.dot-ico { fill: #ff4d6a; }
  body.dark #fdot { background: #f5f5f7; box-shadow: 0 2px 10px rgba(0,0,0,.6); }
  body.dark .topbar button { color: #f5f5f7; background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); box-shadow: 0 2px 10px rgba(0,0,0,.3); }
  body.dark .stats { color: #98989f; }
  body.dark .note { color: #636366; }
  @media (max-width: 480px) {
    body { padding: 16px 16px 52px; overflow-y: auto; }
    main { margin: auto; width: 100%; }
    h1 { font-size: 42px; }
    .sub { font-size: 14.5px; white-space: normal; min-height: 0; }
    .btns { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 24px; padding: 0 8px; }
    .btns a { padding: 13px 10px; font-size: 14.5px; gap: 7px; }
    .btns .go-wrap { display: grid; min-width: 0; }
    .btns .go-wrap .go { width: 100%; }
    .btns .go, .btns .mid, .btns .tg, .btns .health, .statsbox, .topbar button { -webkit-backdrop-filter: blur(8px) saturate(140%); backdrop-filter: blur(8px) saturate(140%); }
    .stats { font-size: 12.5px; margin-top: 20px; }
    .statsbox { margin-top: 20px; padding: 6px 0 2px; }
    .statsgrid { display: grid; grid-template-columns: 1fr 1fr; padding: 10px 12px; gap: 4px 0; }
    .stat { padding: 6px 6px; }
    .stat + .stat { border-inline-start: none; }
    .stat:nth-child(even) { border-inline-start: 1px solid rgba(0,0,0,.08); }
    .stat:nth-child(n+3) { border-top: 1px solid rgba(0,0,0,.08); }
    body.dark .stat:nth-child(even) { border-inline-start-color: rgba(255,255,255,.10); }
    body.dark .stat:nth-child(n+3) { border-top-color: rgba(255,255,255,.10); }
    .note { font-size: 10.5px; bottom: 10px; }
  }
</style>
</head>
<body>
<canvas id="bg" aria-hidden="true"></canvas>
<div class="vignette" aria-hidden="true"></div>
<div id="fdot" aria-hidden="true"></div>
<div class="topbar">
  <button id="langB" type="button">EN</button>
  <div class="top-actions">
    <button id="qrB" type="button" aria-haspopup="dialog"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7v7H4zM6 6v3h3V6zm8-2h8v8h-8zm2 2v4h4V6zm-12 8h7v7H4zm2 2v3h3v-3zm8-3h2v2h-2zm4 0h2v2h-2zm-4 4h2v2h-2zm4 0h2v2h-2zm-8 0h2v4h-2zm4 2h2v2h-2z"/></svg><span id="qrT">کیوآر</span></button>
    <button id="shareB" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92c0-1.61-1.31-2.92-2.92-2.92z"/></svg><span id="shareT">اشتراک</span></button>
    <button id="darkB" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><span id="darkT">تیره</span></button>
  </div>
</div>
<main>
  <h1><span style="--i:0">D</span><span style="--i:1">i</span><span style="--i:2">v</span><span style="--i:3">a</span><span style="--i:4">r</span><span style="--i:5">&nbsp;</span><span style="--i:6">M</span><span style="--i:7">C</span><span style="--i:8">P</span></h1>
  <p class="sub">پل بین دیوار و دستیار هوشمند شما.</p>
  <div class="btns">
    <span class="go-wrap"><a class="go" href="https://github.com/mmdju/divar-mcp"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg><span id="ghT">گیت‌هاب</span></a><span class="stars" id="stars"></span></span>
    <a class="mid" href="https://x.com/MmdjDev"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.59l5.24 6.93 6.07-6.93Zm-1.29 19.5h2.04L6.49 3.24H4.3l13.31 17.41Z"/></svg><span style="font-family:'Outfit','Vazirmatn',system-ui,sans-serif;font-weight:600;letter-spacing:.01em">MmdjDev</span></a>
    <a class="tg" href="https://t.me/Mmdju"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.9 4.4 2.8 11.8c-.7.3-.7 1.2.1 1.4l4.6 1.4 1.7 5.3c.2.7 1.2.9 1.8.3l2.5-2.4 4.8 3.5c.6.4 1.5.1 1.7-.7l2.4-14.5c.2-1-.8-1.9-1.5-1.7zM8.3 13l10.4-6.6c.2-.1.4.2.2.3l-8.7 7.8-.3 2.6-1.6-4.1z"/></svg><span style="font-family:'Outfit','Vazirmatn',system-ui,sans-serif;font-weight:600;letter-spacing:.01em" id="tgT">Mmdju</span></a>
    <a class="health" href="https://divar-mcp.mmdju2.workers.dev/health"><svg class="dot-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2v11h3v9l7-12h-4l4-8z"/></svg><span id="healthT">سلامت سرویس</span><span class="dot wait" id="dot"></span></a>
  </div>
  <section class="statsbox">
    <h2 id="statsH">آمار پروژه</h2>
    <div class="statsgrid">
      <a class="stat" href="https://github.com/mmdju/divar-mcp" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z"/></svg><span class="v" id="stStars">…</span><span class="k" id="stStarsK">استار</span></a>
      <a class="stat" href="https://github.com/mmdju/divar-mcp/forks" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 16.08c-.76 0-1.44.3-1.96.77L8.91 12.7c.05-.23.09-.46.09-.7s-.04-.47-.09-.7l7.05-4.11c.54.5 1.25.81 2.04.81 1.66 0 3-1.34 3-3s-1.34-3-3-3-3 1.34-3 3c0 .24.04.47.09.7L8.04 9.81C7.5 9.31 6.79 9 6 9c-1.66 0-3 1.34-3 3s1.34 3 3 3c.79 0 1.5-.31 2.04-.81l7.12 4.16c-.05.21-.08.43-.08.65 0 1.61 1.31 2.92 2.92 2.92s2.92-1.31 2.92-2.92c0-1.61-1.31-2.92-2.92-2.92z"/></svg><span class="v" id="stForks">…</span><span class="k" id="stForksK">فورک</span></a>
      <a class="stat" href="https://github.com/mmdju/divar-mcp#readme" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22.7 19l-9.1-9.1c.9-2.3.4-5-1.5-6.9-2-2-5-2.4-7.4-1.3L9 6 6 9 1.6 4.7C.4 7.1.9 10.1 2.9 12.1c1.9 1.9 4.6 2.4 6.9 1.5l9.1 9.1c.4.4 1 .4 1.4 0l2.4-2.4c.4-.4.4-1 0-1.4z"/></svg><span class="v" data-count="7">7</span><span class="k" id="stToolsK">ابزار</span></a>
      <a class="stat" href="https://x.com/MmdjDev" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 1.15h3.68l-8.04 9.19L24 22.85h-7.41l-5.8-7.58-6.64 7.58H.47l8.6-9.83L0 1.15h7.59l5.24 6.93 6.07-6.93Zm-1.29 19.5h2.04L6.49 3.24H4.3l13.31 17.41Z"/></svg><span class="xpair"><span class="xp"><b data-count="62" data-suffix="K">62K</b><small id="stXvK">بازدید</small></span><span class="xdot">·</span><span class="xp"><b data-count="750" data-suffix="+">750+</b><small id="stXlK">لایک</small></span></span></a>
    </div>
  </section>
  <p class="note"><span id="noteT">پروژه‌ای مستقل — وابسته به دیوار نیست</span> · <a id="bugL" href="https://github.com/mmdju/divar-mcp/issues/new" target="_blank" rel="noopener">گزارش باگ</a></p>
</main>
<div class="qr-ov" id="qrOv">
  <div class="qr-card" role="dialog" aria-modal="true" aria-labelledby="qrH">
    <svg class="qr" viewBox="-4 -4 37 37" role="img" aria-label="QR Divar MCP"><rect x="-4" y="-4" width="37" height="37" fill="#ffffff"/><path d="M0 0h7v1h-7zM9 0h2v1h-2zM14 0h1v1h-1zM16 0h2v1h-2zM22 0h7v1h-7zM0 1h1v1h-1zM6 1h1v1h-1zM8 1h2v1h-2zM12 1h3v1h-3zM22 1h1v1h-1zM28 1h1v1h-1zM0 2h1v1h-1zM2 2h3v1h-3zM6 2h1v1h-1zM8 2h3v1h-3zM12 2h1v1h-1zM14 2h1v1h-1zM16 2h1v1h-1zM19 2h1v1h-1zM22 2h1v1h-1zM24 2h3v1h-3zM28 2h1v1h-1zM0 3h1v1h-1zM2 3h3v1h-3zM6 3h1v1h-1zM8 3h3v1h-3zM12 3h1v1h-1zM14 3h1v1h-1zM17 3h4v1h-4zM22 3h1v1h-1zM24 3h3v1h-3zM28 3h1v1h-1zM0 4h1v1h-1zM2 4h3v1h-3zM6 4h1v1h-1zM9 4h2v1h-2zM12 4h2v1h-2zM16 4h1v1h-1zM19 4h2v1h-2zM22 4h1v1h-1zM24 4h3v1h-3zM28 4h1v1h-1zM0 5h1v1h-1zM6 5h1v1h-1zM10 5h1v1h-1zM13 5h2v1h-2zM16 5h3v1h-3zM22 5h1v1h-1zM28 5h1v1h-1zM0 6h7v1h-7zM8 6h1v1h-1zM10 6h1v1h-1zM12 6h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM18 6h1v1h-1zM20 6h1v1h-1zM22 6h7v1h-7zM8 7h2v1h-2zM13 7h1v1h-1zM16 7h1v1h-1zM18 7h1v1h-1zM20 7h1v1h-1zM0 8h1v1h-1zM6 8h1v1h-1zM8 8h1v1h-1zM14 8h2v1h-2zM17 8h2v1h-2zM21 8h2v1h-2zM25 8h3v1h-3zM4 9h1v1h-1zM7 9h2v1h-2zM11 9h1v1h-1zM14 9h2v1h-2zM17 9h3v1h-3zM21 9h1v1h-1zM23 9h2v1h-2zM26 9h2v1h-2zM4 10h5v1h-5zM10 10h2v1h-2zM15 10h1v1h-1zM17 10h1v1h-1zM20 10h2v1h-2zM23 10h2v1h-2zM1 11h1v1h-1zM8 11h1v1h-1zM10 11h1v1h-1zM14 11h1v1h-1zM16 11h1v1h-1zM18 11h1v1h-1zM20 11h1v1h-1zM22 11h1v1h-1zM24 11h2v1h-2zM3 12h2v1h-2zM6 12h3v1h-3zM11 12h6v1h-6zM20 12h4v1h-4zM28 12h1v1h-1zM1 13h3v1h-3zM5 13h1v1h-1zM7 13h1v1h-1zM13 13h4v1h-4zM19 13h2v1h-2zM22 13h3v1h-3zM27 13h2v1h-2zM0 14h12v1h-12zM13 14h3v1h-3zM17 14h1v1h-1zM20 14h1v1h-1zM22 14h1v1h-1zM25 14h2v1h-2zM1 15h1v1h-1zM4 15h1v1h-1zM10 15h6v1h-6zM21 15h4v1h-4zM26 15h1v1h-1zM28 15h1v1h-1zM6 16h1v1h-1zM8 16h3v1h-3zM12 16h1v1h-1zM14 16h1v1h-1zM17 16h1v1h-1zM19 16h1v1h-1zM23 16h1v1h-1zM25 16h2v1h-2zM0 17h1v1h-1zM2 17h1v1h-1zM5 17h1v1h-1zM8 17h1v1h-1zM10 17h3v1h-3zM15 17h1v1h-1zM17 17h4v1h-4zM22 17h3v1h-3zM26 17h3v1h-3zM0 18h2v1h-2zM3 18h2v1h-2zM6 18h1v1h-1zM9 18h1v1h-1zM11 18h1v1h-1zM13 18h3v1h-3zM19 18h2v1h-2zM24 18h2v1h-2zM28 18h1v1h-1zM0 19h1v1h-1zM2 19h1v1h-1zM4 19h2v1h-2zM7 19h1v1h-1zM9 19h1v1h-1zM12 19h1v1h-1zM14 19h2v1h-2zM19 19h3v1h-3zM0 20h1v1h-1zM2 20h1v1h-1zM4 20h1v1h-1zM6 20h1v1h-1zM11 20h1v1h-1zM15 20h3v1h-3zM19 20h6v1h-6zM26 20h3v1h-3zM8 21h1v1h-1zM11 21h1v1h-1zM13 21h1v1h-1zM15 21h1v1h-1zM20 21h1v1h-1zM24 21h2v1h-2zM0 22h7v1h-7zM13 22h3v1h-3zM17 22h4v1h-4zM22 22h1v1h-1zM24 22h3v1h-3zM0 23h1v1h-1zM6 23h1v1h-1zM10 23h2v1h-2zM13 23h1v1h-1zM15 23h1v1h-1zM18 23h1v1h-1zM20 23h1v1h-1zM24 23h1v1h-1zM27 23h1v1h-1zM0 24h1v1h-1zM2 24h3v1h-3zM6 24h1v1h-1zM9 24h2v1h-2zM13 24h1v1h-1zM15 24h1v1h-1zM19 24h7v1h-7zM28 24h1v1h-1zM0 25h1v1h-1zM2 25h3v1h-3zM6 25h1v1h-1zM10 25h2v1h-2zM13 25h1v1h-1zM15 25h4v1h-4zM21 25h1v1h-1zM25 25h2v1h-2zM28 25h1v1h-1zM0 26h1v1h-1zM2 26h3v1h-3zM6 26h1v1h-1zM9 26h10v1h-10zM21 26h7v1h-7zM0 27h1v1h-1zM6 27h1v1h-1zM11 27h2v1h-2zM19 27h1v1h-1zM22 27h1v1h-1zM24 27h3v1h-3zM28 27h1v1h-1zM0 28h7v1h-7zM8 28h2v1h-2zM13 28h1v1h-1zM15 28h1v1h-1zM17 28h1v1h-1zM19 28h1v1h-1zM22 28h3v1h-3zM26 28h1v1h-1z" fill="#1d1d1f"/></svg>
    <h2 id="qrH">اسکن با گوشی</h2>
    <p>divar-mcp.mmdju2.workers.dev</p>
    <div class="row"><button id="qrCopy" type="button"><span id="qrCopyT">کپی پیوند</span></button><button id="qrClose" type="button"><span id="qrCloseT">بستن</span></button></div>
  </div>
</div>
<script>
  var __mx = -999, __my = -999;
  (function () {
    var cv = document.getElementById("bg"), cx = cv.getContext("2d");
    var coarse = matchMedia("(pointer: coarse)").matches;
    var W = 0, H = 0, GAP = coarse ? 34 : 24, cols = 0, ox = [], oy = [];
    var DPR = coarse ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var force = 4;
    function kick(n) { force = Math.max(force, n || 4); }
    function size() {
      W = innerWidth; H = innerHeight;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      cx.setTransform(DPR, 0, 0, DPR, 0, 0);
      cols = Math.ceil(W / GAP);
      var n = cols * Math.ceil(H / GAP), i;
      ox = []; oy = [];
      for (i = 0; i < n; i++) { ox[i] = 0; oy[i] = 0; }
      kick(4);
    }
    size(); addEventListener("resize", size);
    addEventListener("orientationchange", function () { setTimeout(size, 50); });
    var lx = -1000, ly = -1000;
    var lastT = 0, lastB = 0, lastL = 0, lastR = 0, lastDark = null;
    try {
      new MutationObserver(function () { kick(5); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    } catch (e) {}
    ["darkB", "langB"].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener("click", function () { kick(6); });
    });
    var rafId = 0;
    function frame() {
      rafId = requestAnimationFrame(frame);
      var mb = document.querySelector(".sub").getBoundingClientRect();
      var darkBg = document.body.classList.contains("dark");
      if (darkBg !== lastDark) { lastDark = darkBg; kick(5); }
      if (Math.abs(mb.top - lastT) > 1 || Math.abs(mb.bottom - lastB) > 1 || Math.abs(mb.left - lastL) > 1 || Math.abs(mb.right - lastR) > 1) {
        lastT = mb.top; lastB = mb.bottom; lastL = mb.left; lastR = mb.right;
        kick(3);
      }
      var i, moved = (__mx !== lx || __my !== ly);
      lx = __mx; ly = __my;
      if (!moved && force <= 0) {
        var settled = true;
        for (i = 0; i < ox.length; i++) {
          if (ox[i] > 0.06 || ox[i] < -0.06 || oy[i] > 0.06 || oy[i] < -0.06) { settled = false; break; }
        }
        if (settled) return;
      }
      if (force > 0) force--;
      var mT = mb.top - 14, mB = mb.bottom + 14, mL = mb.left - 24, mR = mb.right + 24;
      cx.clearRect(0, 0, W, H);
      var idx = 0, y, x;
      for (y = GAP / 2; y < H; y += GAP) {
        for (x = GAP / 2; x < W; x += GAP) {
          var tx = 0, ty = 0;
          if (!calm && __mx > -500) {
            var ddx = x - __mx, ddy = y - __my, d = Math.sqrt(ddx * ddx + ddy * ddy);
            if (d < 90 && d > 1) { var f = (1 - d / 90) * 10; tx = ddx / d * f; ty = ddy / d * f; }
          }
          var px = ox[idx] + (tx - ox[idx]) * 0.2, py = oy[idx] + (ty - oy[idx]) * 0.2;
          ox[idx] = px; oy[idx] = py; idx++;
          var inMain = (x + px > mL && x + px < mR && y + py > mT && y + py < mB);
          var RR = coarse ? 1.7 : 1.35;
          if (darkBg) cx.fillStyle = inMain ? (coarse ? "rgba(255,255,255,.11)" : "rgba(255,255,255,.09)") : (coarse ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.13)");
          else cx.fillStyle = inMain ? (coarse ? "rgba(0,0,0,.14)" : "rgba(0,0,0,.12)") : (coarse ? "rgba(0,0,0,.24)" : "rgba(0,0,0,.18)");
          cx.beginPath(); cx.arc(x + px, y + py, RR, 0, 7); cx.fill();
        }
      }
    }
    frame();
    // A hidden tab has no pixels to paint, but the loop above would still burn
    // a frame budget per tick. Cancel it on hide and re-enter on show.
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) { cancelAnimationFrame(rafId); rafId = 0; }
      else if (!rafId) { force = 5; frame(); }
    });
  })();
  (function () {
    if (matchMedia("(pointer: coarse)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var dx = document.getElementById("fdot");
    var shown = false;
    addEventListener("pointermove", function (e) {
      __mx = e.clientX; __my = e.clientY;
      if (!shown) { shown = true; document.body.classList.add("follow-on"); }
      dx.style.transform = "translate(" + (e.clientX - 5) + "px," + (e.clientY - 5) + "px)";
    }, { passive: true });
    document.addEventListener("mouseleave", function () { shown = false; document.body.classList.remove("follow-on"); __mx = -999; __my = -999; });
  })();
  (function () {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var t = null;
    function touch(e) {
      var th = e.changedTouches && e.changedTouches[0];
      if (!th) return;
      if (e.target && e.target.closest && e.target.closest("a,button")) return;
      __mx = th.clientX; __my = th.clientY;
      if (t) clearTimeout(t);
      t = setTimeout(function () { __mx = -999; __my = -999; }, 600);
    }
    addEventListener("touchstart", touch, { passive: true });
    addEventListener("touchmove", touch, { passive: true });
  })();
  setTimeout(function () {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.querySelector("h1").classList.add("shimmer");
      var mn = document.querySelector("main");
      var t0 = performance.now();
      if (matchMedia("(pointer: coarse)").matches) {
        setInterval(function () {
          var t = ((performance.now() - t0) % 3200) / 3200;
          mn.style.setProperty("--sw", t.toFixed(4));
        }, 50);
      } else (function swLoop() {
        var t = ((performance.now() - t0) % 3200) / 3200;
        mn.style.setProperty("--sw", t.toFixed(4));
        requestAnimationFrame(swLoop);
      })();
    }
  }, 1800);
  window.__lines = [
    "پل بین دیوار و دستیار هوشمند شما.",
    "فقط حرف بزن: «خونه دوخوابه تهران؟»",
    "خواندنی و امن — بدون کلید و لاگین."
  ];
  window.__lineIdx = 0;
  window.__startTyping = function () {
    var el = document.querySelector(".sub");
    var myTick = (window.__typeTick = (window.__typeTick || 0) + 1);
    function alive() { return myTick === window.__typeTick; }
    function typeLine() {
      if (!alive()) return;
      var txt = window.__lines[window.__lineIdx % window.__lines.length], k = 0;
      el.textContent = "";
      (function step() {
        if (!alive()) return;
        k++;
        el.textContent = txt.slice(0, k);
        if (k < txt.length) setTimeout(step, 34);
        else setTimeout(function () { if (alive()) eraseLine(); }, 2600);
      })();
    }
    function eraseLine() {
      if (!alive()) return;
      (function step() {
        if (!alive()) return;
        var t = el.textContent;
        if (t.length > 0) { el.textContent = t.slice(0, -2); setTimeout(step, 12); }
        else { window.__lineIdx = (window.__lineIdx + 1) % window.__lines.length; typeLine(); }
      })();
    }
    el.style.animation = "none"; el.style.opacity = "1";
    typeLine();
  };
  (function () {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setTimeout(function () { window.__startTyping(); }, 1500);
  })();
  fetch("https://divar-mcp.mmdju2.workers.dev/health").then(function (r) { return r.json(); }).then(function (j) {
    document.getElementById("dot").classList.remove("wait");
    document.getElementById("dot").classList.add("on");
    var enQ = document.documentElement.lang === "en";
    var noVer = matchMedia("(pointer: coarse)").matches;
    document.getElementById("healthT").textContent = (enQ ? "Service is live" : "سرویس زنده است") + (!noVer && j.version ? (enQ ? " · v" : " · نسخه ") + j.version : "");
  document.querySelectorAll(".btns a, .topbar button").forEach(function (a) {
    a.addEventListener("click", function () {
      try { if (navigator.vibrate && !matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(10); } catch (e) {}
    });
  });
  document.getElementById("shareB").addEventListener("click", function () {
    var data = { title: "Divar MCP", text: document.documentElement.lang === "en" ? "The bridge between Divar and your AI assistant — search, compare, real prices." : "پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی.", url: location.href };
    if (navigator.share) { navigator.share(data).catch(function () {}); return; }
    function done() { var t = document.getElementById("shareT"); var back = document.documentElement.lang === "en" ? "Share" : "اشتراک"; t.textContent = document.documentElement.lang === "en" ? "Link copied" : "پیوند کپی شد"; setTimeout(function () { t.textContent = back; }, 1600); }
    if (navigator.clipboard) { navigator.clipboard.writeText(location.href).then(done, done); return; }
    var i = document.createElement("input"); i.value = location.href; document.body.appendChild(i); i.select();
    try { document.execCommand("copy"); } catch (err) {}
    document.body.removeChild(i); done();
  });
  }).catch(function () { var d = document.getElementById("dot"); d.classList.remove("wait"); d.classList.add("bad"); document.getElementById("healthT").textContent = document.documentElement.lang === "en" ? "Service unavailable" : "سرویس در دسترس نیست"; });
  (function () {
    var ov = document.getElementById("qrOv");
    if (!ov) return;
    function open() { ov.classList.add("open"); }
    function close() { ov.classList.remove("open"); }
    document.getElementById("qrB").addEventListener("click", open);
    document.getElementById("qrClose").addEventListener("click", close);
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    document.getElementById("qrCopy").addEventListener("click", function () {
      var u = "https://divar-mcp.mmdju2.workers.dev/";
      var t = document.getElementById("qrCopyT");
      var back = t.textContent;
      function done(ok) { t.textContent = document.documentElement.lang === "en" ? (ok ? "Copied" : "Copy link") : (ok ? "کپی شد" : "کپی پیوند"); setTimeout(function () { t.textContent = back; }, 1600); }
      if (navigator.clipboard) { navigator.clipboard.writeText(u).then(function () { done(true); }, function () { done(false); }); return; }
      var i = document.createElement("input"); i.value = u; document.body.appendChild(i); i.select();
      try { document.execCommand("copy"); done(true); } catch (err) { done(false); }
      document.body.removeChild(i);
    });
  })();
  function countUp(el, target, suffix) {
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = target + (suffix || ""); return; }
    var t0 = null, dur = 1200;
    el.textContent = "0" + (suffix || "");
    (function step(t) {
      if (!t0) t0 = t || performance.now();
      var p = Math.min(((t || performance.now()) - t0) / dur, 1);
      var e = 1 - Math.pow(1 - p, 3);
      el.textContent = Math.round(target * e) + (suffix || "");
      if (p < 1) requestAnimationFrame(step);
    })();
  }
  window.__countUp = countUp;
  window.__statsSeen = false;
  window.__pendingStats = {};
  var __loadT = performance.now();
  function runStats() {
    if (window.__statsSeen) return;
    window.__statsSeen = true;
    var wait = Math.max(0, 1250 - (performance.now() - __loadT));
    setTimeout(function () {
      document.querySelectorAll(".statsbox [data-count]").forEach(function (el) {
        countUp(el, parseInt(el.getAttribute("data-count"), 10) || 0, el.getAttribute("data-suffix") || "");
      });
      Object.keys(window.__pendingStats).forEach(function (id) {
        countUp(document.getElementById(id), window.__pendingStats[id], "");
      });
    }, wait);
  }
  try {
    var __sb = document.querySelector(".statsbox");
    var __io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { runStats(); __io.disconnect(); } });
    }, { threshold: 0.3 });
    if (__sb) __io.observe(__sb); else runStats();
  } catch (e) { setTimeout(runStats, 1500); }
  setTimeout(runStats, 4000);
  function setLiveStat(id, val) {
    var el = document.getElementById(id);
    if (window.__statsSeen) countUp(el, val, "");
    else { window.__pendingStats[id] = val; if (el) el.textContent = val; }
  }
  fetch("https://api.github.com/repos/mmdju/divar-mcp").then(function (r) { return r.json(); }).then(function (j) {
    if (j && j.stargazers_count != null) {
      document.getElementById("stars").textContent = "★ " + j.stargazers_count;
      setLiveStat("stStars", j.stargazers_count);
      if (j.forks_count != null) setLiveStat("stForks", j.forks_count);
    }
  }).catch(function () {});
  var FA_LINES = window.__lines.slice();
  var EN_LINES = [
    "The bridge between Divar and your AI.",
    "Just ask: «two-bedroom in Tehran?»",
    "Read-only — no key, no login."
  ];
  var HEALTH_OK_EN = "Service is live", STATS_EN = "236 categories · 1177 cities", NOTE_EN = "Independent project — not affiliated with Divar", SHARE_EN = "Share", SHARED_EN = "Link copied", GH_EN = "GitHub", VER_EN = " · v", QR_EN = "QR", QRH_EN = "Scan with your phone", QRCOPY_EN = "Copy link", QRCLOSE_EN = "Close";
  var HEALTH_OK_FA = "سرویس زنده است", STATS_FA = "۲۳۶ دسته · ۱۱۷۷ شهر", NOTE_FA = "پروژه‌ای مستقل — وابسته به دیوار نیست", SHARE_FA = "اشتراک", SHARED_FA = "پیوند کپی شد", GH_FA = "گیت‌هاب", VER_FA = " · نسخه ", QR_FA = "کیوآر", QRH_FA = "اسکن با گوشی", QRCOPY_FA = "کپی پیوند", QRCLOSE_FA = "بستن";
  var STATH_EN = "Project stats", STATH_FA = "آمار پروژه", STST_EN = "Stars", STST_FA = "استار", STFK_EN = "Forks", STFK_FA = "فورک", STTL_EN = "Tools", STTL_FA = "ابزار", STXV_EN = "views", STXV_FA = "بازدید", STXL_EN = "likes", STXL_FA = "لایک";
  var isEn = false;
  document.getElementById("langB").addEventListener("click", function () {
    isEn = !isEn;
    var L = document.documentElement;
    L.lang = isEn ? "en" : "fa";
    L.dir = isEn ? "ltr" : "rtl";
    document.title = "Divar MCP";
    document.getElementById("langB").textContent = isEn ? "FA" : "EN";
    document.getElementById("ghT").textContent = isEn ? GH_EN : GH_FA;
    document.getElementById("noteT").textContent = isEn ? NOTE_EN : NOTE_FA;
    document.getElementById("statsH").textContent = isEn ? STATH_EN : STATH_FA;
    document.getElementById("stStarsK").textContent = isEn ? STST_EN : STST_FA;
    document.getElementById("stForksK").textContent = isEn ? STFK_EN : STFK_FA;
    document.getElementById("stToolsK").textContent = isEn ? STTL_EN : STTL_FA;
    document.getElementById("stXvK").textContent = isEn ? STXV_EN : STXV_FA;
    document.getElementById("stXlK").textContent = isEn ? STXL_EN : STXL_FA;
    document.getElementById("shareT").textContent = isEn ? SHARE_EN : SHARE_FA;
    document.getElementById("qrT").textContent = isEn ? QR_EN : QR_FA;
    document.getElementById("qrH").textContent = isEn ? QRH_EN : QRH_FA;
    document.getElementById("qrCopyT").textContent = isEn ? QRCOPY_EN : QRCOPY_FA;
    document.getElementById("qrCloseT").textContent = isEn ? QRCLOSE_EN : QRCLOSE_FA;
    document.getElementById("darkT").textContent = isEn ? (document.body.classList.contains("dark") ? "Light" : "Dark") : (document.body.classList.contains("dark") ? "روشن" : "تیره");
    window.__lines = isEn ? EN_LINES : FA_LINES;
    window.__lineIdx = 0;
    document.getElementById("bugL").textContent = isEn ? "Report a bug" : "گزارش باگ";
    if (window.__startTyping) window.__startTyping();
    else document.querySelector(".sub").textContent = window.__lines[0];
    var dot = document.getElementById("dot");
    if (dot.classList.contains("on")) {
      var v = matchMedia("(pointer: coarse)").matches ? "" : document.getElementById("healthT").textContent.replace(/.*[vVنسخه]\\s?/, "");
      document.getElementById("healthT").textContent = (isEn ? HEALTH_OK_EN : HEALTH_OK_FA) + (v ? (isEn ? VER_EN : VER_FA) + v : "");
    } else if (dot.classList.contains("bad")) {
      document.getElementById("healthT").textContent = isEn ? "Service unavailable" : "سرویس در دسترس نیست";
    } else {
      document.getElementById("healthT").textContent = isEn ? "Service health" : "سلامت سرویس";
    }
  });
  try {
    if (localStorage.getItem("divar-dark") === "1") document.body.classList.add("dark");
    else if (!localStorage.getItem("divar-dark") && matchMedia("(prefers-color-scheme: dark)").matches) document.body.classList.add("dark");
  } catch (e) {}
  function syncDarkT() { document.getElementById("darkT").textContent = document.documentElement.lang === "en" ? (document.body.classList.contains("dark") ? "Light" : "Dark") : (document.body.classList.contains("dark") ? "روشن" : "تیره"); try { document.getElementById("tcm").content = document.body.classList.contains("dark") ? "#101014" : "#e9e9ef"; } catch (e) {} }
  syncDarkT();
  document.getElementById("darkB").addEventListener("click", function () {
    document.body.classList.toggle("dark");
    try { localStorage.setItem("divar-dark", document.body.classList.contains("dark") ? "1" : "0"); } catch (e) {}
    syncDarkT();
  });
</script>
</body>
</html>
`;
// Human-friendly guide for GET /mcp (agents use POST, untouched).
// Generated from ../landing/divar-mcp-page.html - edit that file, then run: node scripts/gen-landing.mjs
 export const MCP_PAGE = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MCP · Divar MCP</title>
<link rel="canonical" href="https://divar-mcp.mmdju2.workers.dev/mcp">
<meta name="robots" content="noindex, follow">
<meta name="keywords" content="دیوار MCP, Divar MCP, MCP سرور دیوار, اتصال دیوار به هوش مصنوعی, قیمت دیوار, جستجوی دیوار">
<meta property="og:locale" content="fa_IR">
<meta property="og:locale:alternate" content="en_US">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Divar MCP">
<link rel="manifest" href='data:application/manifest+json,%7B%22name%22%3A%22Divar%20MCP%22%2C%22short_name%22%3A%22Divar%20MCP%22%2C%22display%22%3A%22standalone%22%2C%22dir%22%3A%22rtl%22%2C%22lang%22%3A%22fa%22%2C%22start_url%22%3A%22.%22%2C%22background_color%22%3A%22%23e9e9ef%22%2C%22theme_color%22%3A%22%23e9e9ef%22%7D'>
<script type="application/ld+json">
{"@context":"https://schema.org","@type":"WebSite","name":"Divar MCP","alternateName":"دیوار MCP","url":"https://divar-mcp.mmdju2.workers.dev/","description":"پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.","inLanguage":["fa","en"]}
</script>
<meta name="description" content="پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.">
<meta name="theme-color" id="tcm" content="#e9e9ef">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Divar MCP">
<meta property="og:title" content="Divar MCP">
<meta property="og:description" content="پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.">
<meta property="og:url" content="https://divar-mcp.mmdju2.workers.dev/mcp">
<meta property="og:image" content="https://divar-mcp.mmdju2.workers.dev/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Divar MCP">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Divar MCP">
<meta name="twitter:description" content="پل بین دیوار و دستیار هوشمند شما — جست‌وجو، مقایسه و قیمت واقعی، بدون کلید و لاگین.">
<meta name="twitter:image" content="https://divar-mcp.mmdju2.workers.dev/og.png">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23ffffff'/%3E%3Crect x='1.5' y='1.5' width='61' height='61' rx='14.5' fill='none' stroke='%23e4e4e9' stroke-width='3'/%3E%3Ctext x='32' y='44' font-family='Arial,sans-serif' font-size='36' font-weight='bold' text-anchor='middle' fill='%23e4002b'%3ED%3C/text%3E%3C/svg%3E">
<link rel="icon" type="image/svg+xml" media="(prefers-color-scheme: dark)" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='16' fill='%23101014'/%3E%3Crect x='1.5' y='1.5' width='61' height='61' rx='14.5' fill='none' stroke='%233a3a42' stroke-width='3'/%3E%3Ctext x='32' y='44' font-family='Arial,sans-serif' font-size='36' font-weight='bold' text-anchor='middle' fill='%23ff5c7a'%3ED%3C/text%3E%3C/svg%3E">
<link rel="apple-touch-icon" href="https://raw.githubusercontent.com/mmdju/divar-mcp/main/assets/divar-mcp.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Outfit:wght@500;600;700;800&family=Nunito:wght@900&display=swap" rel="stylesheet">
<style>
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 400; font-display: swap;
    src: url("/vazirmatn-400.woff2") format("woff2");
  }
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 500; font-display: swap;
    src: url("/vazirmatn-500.woff2") format("woff2");
  }
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 700; font-display: swap;
    src: url("/vazirmatn-700.woff2") format("woff2");
  }
  @font-face {
    font-family: "Vazirmatn"; font-style: normal; font-weight: 800; font-display: swap;
    src: url("/vazirmatn-800.woff2") format("woff2");
  }
  * { box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    margin: 0; display: flex; align-items: center; justify-content: center;
    font-family: "Vazirmatn", system-ui, -apple-system, sans-serif;
    color: #1d1d1f; line-height: 2; padding: 20px; overflow: hidden;
    background-color: #e9e9ef;
    background-image: radial-gradient(1100px 520px at 50% -8%, #ffffff 0%, rgba(255,255,255,0) 55%), radial-gradient(900px 700px at 50% 115%, rgba(30,30,40,.10) 0%, rgba(30,30,40,0) 55%);
  }
  main { text-align: center; max-width: 640px; position: relative; z-index: 2; }
  .endpoint { display: inline-flex; align-items: center; gap: 8px; direction: ltr; font-family: ui-monospace, "SF Mono", Menlo, Consolas, monospace; font-size: 13px; color: #1c2128; background: rgba(255,255,255,.65); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.8); border-radius: 12px; padding: 8px 12px; margin-top: 18px; opacity: 0; animation: rise .9s cubic-bezier(.2,.7,.2,1) .7s forwards; }
  .endpoint code { user-select: all; }
  .endpoint button { font-family: inherit; font-size: 12px; font-weight: 600; cursor: pointer; border: 1px solid rgba(0,0,0,.08); background: #1d1d1f; color: #fff; border-radius: 999px; padding: 4px 14px; }
  .steps { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 14px; opacity: 0; animation: rise .9s cubic-bezier(.2,.7,.2,1) .8s forwards; }
  .steps span { font-size: 12px; font-weight: 500; color: #3a3a3e; background: rgba(255,255,255,.5); border: 1px solid rgba(255,255,255,.8); border-radius: 999px; padding: 4px 14px; }
  body.dark .endpoint { color: #f5f5f7; background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); }
  body.dark .endpoint button { background: #f5f5f7; color: #101014; border-color: transparent; }
  body.dark .steps span { color: #c7c7cc; background: rgba(28,28,32,.5); border-color: rgba(255,255,255,.1); }
  .backrow { margin-top: 20px; opacity: 0; animation: rise .9s cubic-bezier(.2,.7,.2,1) .9s forwards; }
  .backrow .back { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; text-decoration: none; color: #1c2128; background: rgba(255,255,255,.65); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.8); border-radius: 999px; padding: 9px 24px; transition: transform .15s ease, box-shadow .15s ease; }
  .backrow .back:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(0,0,0,.10), inset 0 1px 0 rgba(255,255,255,.8); }
  body.dark .backrow .back { color: #f5f5f7; background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); box-shadow: 0 2px 10px rgba(0,0,0,.3), inset 0 1px 0 rgba(255,255,255,.08); }
  @media (prefers-reduced-motion: reduce) { .endpoint, .steps, .backrow { opacity: 1; animation: none; } }
  h1 {
    font-size: 64px; font-weight: 800; margin: 0; line-height: 1.4; letter-spacing: 0;
    direction: ltr; color: #1d1d1f;
    font-family: "Outfit", "Vazirmatn", system-ui, sans-serif;
  }
  h1 span { display: inline-block; animation: enter .8s ease both; animation-delay: calc(var(--i) * .08s); }
  @keyframes enter { from { opacity: 0; filter: blur(10px); } to { opacity: 1; filter: blur(0); } }
  h1.shimmer {
    background: linear-gradient(110deg,#1d1d1f 40%,#e11d48 48%,#fecdd3 50%,#e11d48 52%,#1d1d1f 60%);
    background-size: 250% auto;
    -webkit-background-clip: text; background-clip: text; color: transparent;
    background-position: calc((1 - var(--sw, 0)) * 100%) center;
  }
  h1.shimmer span { animation: none; }
  @keyframes rise { to { opacity: 1; transform: none; } }
  .sub { color: #1d1d1f; font-size: 16px; font-weight: 600; margin: 2px 0 0; min-height: 2em; white-space: nowrap; opacity: 0; animation: rise .9s cubic-bezier(.2,.7,.2,1) .35s forwards; transition: opacity .45s ease; text-shadow: 0 0 22px #e9e9ef, 0 0 10px #e9e9ef, 0 0 3px #e9e9ef, 0 1px 4px #e9e9ef, 0 2px 4px rgba(0,0,0,.18); }
  .btns { opacity: 0; animation: rise .9s cubic-bezier(.2,.7,.2,1) .55s forwards; }
  #fdot { position: fixed; left: 0; top: 0; width: 10px; height: 10px; border-radius: 50%; pointer-events: none; z-index: 3; opacity: 0; background: #1d1d1f; box-shadow: 0 2px 10px rgba(0,0,0,.3); }
  body.follow-on #fdot { opacity: 1; }
  #bg { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0; pointer-events: none; }
  .vignette { position: fixed; inset: 0; z-index: 1; pointer-events: none; background: radial-gradient(ellipse at center, transparent 46%, rgba(20,20,30,.20) 100%); }
  @media (prefers-reduced-motion: reduce) {
    h1, .sub, .btns, .stats, .note { opacity: 1; animation: none; transform: none; transition: none; }
    .qr-ov, .qr-card { transition: none; }
    h1 span { animation: none; }
    .btns a::after { animation: none; opacity: 0; }
    .btns a:hover { animation: none; }
    .dot.wait { animation: none; opacity: 1; }
    #fdot { display: none; }
  }
  .btns { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; margin-top: 22px; }
  .btns a {
    font-size: 15px; font-weight: 600; text-decoration: none;
    border-radius: 999px; padding: 11px 32px;
    display: inline-flex; align-items: center; justify-content: center; gap: 9px;
    line-height: 1.6; position: relative; overflow: hidden;
  }
  .btns a::after {
    content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: 40%;
    background: linear-gradient(90deg, transparent, rgba(255,255,255,.75), transparent);
    pointer-events: none; opacity: 0;
  }
  main.synced .btns a::after { opacity: 1; transform: translateX(calc(var(--sw, 0) * 450% - 150%)) skewX(-15deg); }
  .btns a:hover { animation: jelly .6s ease; }
  @keyframes jelly {
    0% { transform: scale(1,1); } 25% { transform: scale(1.15,.85); }
    45% { transform: scale(.92,1.1); } 65% { transform: scale(1.03,.97); }
    100% { transform: scale(1,1); }
  }
  .btns svg { display: block; flex: none; }
  .btns .dot { flex: none; }
  .btns a:focus-visible { outline: 2px solid #e4002b; outline-offset: 2px; }
  .btns .go, .btns .mid {
    background: rgba(255,255,255,.65);
    -webkit-backdrop-filter: blur(14px) saturate(160%);
    backdrop-filter: blur(14px) saturate(160%);
    border: 1px solid rgba(255,255,255,.9);
    box-shadow: 0 2px 10px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.8);
    transition: transform .15s ease, box-shadow .15s ease;
  }
  .btns .go { color: #1c2128; }
  .btns .mid { color: #000; }
  .btns .go:hover, .btns .mid:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(0,0,0,.10), inset 0 1px 0 rgba(255,255,255,.8); }
  .btns .go svg { width: 19px; height: 19px; fill: #1c2128; }
  .btns .mid svg { width: 15px; height: 15px; fill: #000; }
  .btns .health {
    font-weight: 500; color: #6e6e73;
    background: rgba(255,255,255,.65);
    -webkit-backdrop-filter: blur(14px) saturate(160%);
    backdrop-filter: blur(14px) saturate(160%);
    border: 1px solid rgba(255,255,255,.9);
    box-shadow: 0 2px 10px rgba(0,0,0,.06), inset 0 1px 0 rgba(255,255,255,.8);
    transition: transform .15s ease, box-shadow .15s ease;
  }
  .btns .health:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(0,0,0,.10), inset 0 1px 0 rgba(255,255,255,.8); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: #c7c7cc; flex: none; }
  .dot.wait { animation: blinkdot 1s ease-in-out infinite; }
  .dot.bad { background: #d70015; }
  @keyframes blinkdot { 50% { opacity: .25; } }
  .dot.on { background: #1d8127; position: relative; }
  .dot.on::after { content: ""; position: absolute; inset: -4px; border-radius: 50%; border: 2px solid rgba(29,129,39,.6); animation: ping 1.8s ease-out infinite; }
  @keyframes ping { from { transform: scale(.5); opacity: 1; } to { transform: scale(1.4); opacity: 0; } }
  .stats { color: #b3b3b9; font-size: 12px; font-weight: 400; margin: 18px 0 0; opacity: 0; animation: rise 1s ease 1s forwards; }
  .note { position: fixed; bottom: 12px; left: 0; right: 0; margin: 0; padding: 0 16px; text-align: center; font-size: 11px; font-weight: 400; color: #c8c8ce; opacity: 0; animation: rise 1s ease 1.2s forwards; pointer-events: none; }
  .note a { color: inherit; pointer-events: auto; text-decoration: none; }
  .note a:hover { text-decoration: underline; }
  .qr-ov { position: fixed; inset: 0; z-index: 9; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(0,0,0,.25); -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); opacity: 0; pointer-events: none; transition: opacity .2s ease; }
  .qr-ov.open { opacity: 1; pointer-events: auto; }
  .qr-card { background: rgba(255,255,255,.85); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 12px 40px rgba(0,0,0,.18), inset 0 1px 0 rgba(255,255,255,.8); border-radius: 22px; padding: 20px 20px 16px; text-align: center; max-width: 300px; width: 100%; transform: scale(.95); transition: transform .2s ease; }
  .qr-ov.open .qr-card { transform: scale(1); }
  .qr-card svg.qr { width: 200px; height: 200px; display: block; margin: 0 auto; border-radius: 12px; background: #fff; padding: 10px; shape-rendering: crispEdges; }
  .qr-card h2 { font-size: 15px; font-weight: 700; margin: 12px 0 2px; }
  .qr-card p { font-size: 12px; font-weight: 400; color: #6e6e73; margin: 0 0 12px; direction: ltr; }
  .qr-card .row { display: flex; gap: 8px; justify-content: center; }
  .qr-card button { font-family: inherit; font-size: 12px; font-weight: 500; color: #1c2128; background: rgba(255,255,255,.65); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.06); border-radius: 999px; padding: 6px 16px; cursor: pointer; }
  body.dark .qr-card { background: rgba(28,28,32,.9); border-color: rgba(255,255,255,.12); box-shadow: 0 12px 40px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,255,255,.08); color: #f5f5f7; }
  body.dark .qr-card p { color: #98989f; }
  body.dark .qr-card button { color: #f5f5f7; background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); }
  .btns .go-wrap { position: relative; display: inline-flex; }
  .btns .go-wrap .go { flex: 1; }
  .btns .go-wrap .stars { position: absolute; top: -10px; inset-inline-start: -6px; font-size: 11px; font-weight: 700; color: #1c2128; font-family: "Outfit", system-ui, sans-serif; background: #fff; border: 1px solid rgba(0,0,0,.08); box-shadow: 0 2px 8px rgba(0,0,0,.10); border-radius: 999px; padding: 0 9px; direction: ltr; line-height: 1.8; white-space: nowrap; pointer-events: none; }
  .btns .go-wrap .stars:empty { display: none; }
  body.dark .btns .go-wrap .stars { color: #f5f5f7; background: #1c1c20; border-color: rgba(255,255,255,.14); box-shadow: 0 2px 8px rgba(0,0,0,.4); }
  .topbar { position: fixed; top: 14px; left: 16px; right: 16px; display: flex; justify-content: space-between; align-items: center; z-index: 5; opacity: 0; animation: rise 1s ease .8s forwards; }
  .top-actions { display: flex; gap: 8px; }
  .topbar button { font-family: inherit; font-size: 12px; font-weight: 500; color: #1c2128; background: rgba(255,255,255,.65); -webkit-backdrop-filter: blur(14px) saturate(160%); backdrop-filter: blur(14px) saturate(160%); border: 1px solid rgba(255,255,255,.9); box-shadow: 0 2px 10px rgba(0,0,0,.06); border-radius: 999px; padding: 6px 16px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: transform .15s ease, box-shadow .15s ease; }
  .topbar button:hover { transform: translateY(-1px); box-shadow: 0 8px 22px rgba(0,0,0,.10); }
  .topbar button svg { width: 14px; height: 14px; fill: currentColor; display: block; }
  body { transition: background-color .3s ease, color .3s ease; }
  html[lang="en"] body { font-family: "Outfit", "Vazirmatn", system-ui, sans-serif; }
  html[lang="en"] .sub, html[lang="en"] .btns a, html[lang="en"] .topbar button { letter-spacing: .01em; }
  body.dark { background-color: #101014; color: #f5f5f7; background-image: radial-gradient(1100px 520px at 50% -8%, rgba(255,255,255,.07) 0%, rgba(255,255,255,0) 60%), radial-gradient(900px 700px at 50% 115%, rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 55%); }
  body.dark .vignette { background: radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,.55) 100%); }
  body.dark h1 { color: #e4002b; }
  body.dark h1.shimmer { background: linear-gradient(110deg,#f5f5f7 40%,#e11d48 48%,#fecdd3 50%,#e11d48 52%,#f5f5f7 60%); background-size: 250% auto; -webkit-background-clip: text; background-clip: text; color: transparent; background-position: calc((1 - var(--sw, 0)) * 100%) center; }
  body.dark .sub { color: #f5f5f7; text-shadow: 0 0 18px #101014, 0 0 6px #101014, 0 0 2px #101014, 0 1px 3px #101014, 0 1px 2px rgba(0,0,0,.6); }
  body.dark .btns .go, body.dark .btns .mid, body.dark .btns .health { color: #f5f5f7; background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); box-shadow: 0 2px 10px rgba(0,0,0,.3), inset 0 1px 0 rgba(255,255,255,.08); }
  body.dark .btns .go svg { fill: #f5f5f7; }
  body.dark .btns .mid svg { fill: #fff; }
  body.dark #fdot { background: #f5f5f7; box-shadow: 0 2px 10px rgba(0,0,0,.6); }
  body.dark .topbar button { color: #f5f5f7; background: rgba(28,28,32,.6); border-color: rgba(255,255,255,.12); box-shadow: 0 2px 10px rgba(0,0,0,.3); }
  body.dark .stats { color: #98989f; }
  body.dark .note { color: #636366; }
  @media (max-width: 480px) {
    body { padding: 16px 16px 52px; overflow-y: auto; }
    main { margin: auto; width: 100%; }
    h1 { font-size: 42px; }
    .sub { font-size: 14.5px; white-space: normal; min-height: 0; }
    .btns { flex-direction: column; align-items: stretch; gap: 12px; margin-top: 26px; padding: 0 20px; }
    .btns a { padding: 13px 26px; font-size: 16px; }
    .stats { font-size: 12.5px; margin-top: 20px; }
    .note { font-size: 10.5px; bottom: 10px; }
  }
</style>
</head>
<body>
<canvas id="bg" aria-hidden="true"></canvas>
<div class="vignette" aria-hidden="true"></div>
<div id="fdot" aria-hidden="true"></div>
<div class="topbar">
  <button id="langB" type="button">EN</button>
  <div class="top-actions">
    <button id="darkB" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg><span id="darkT">تیره</span></button>
  </div>
</div>
<main>
  <h1><span style="--i:0">D</span><span style="--i:1">i</span><span style="--i:2">v</span><span style="--i:3">a</span><span style="--i:4">r</span><span style="--i:5">&nbsp;</span><span style="--i:6">M</span><span style="--i:7">C</span><span style="--i:8">P</span></h1>
  <p class="sub" id="mcpSub">این آدرس مخصوص اتصال دستیار هوشمنده، نه مرورگر.</p>
  <div class="endpoint"><code id="mcpUrl">https://divar-mcp.mmdju2.workers.dev/mcp</code><button id="mcpCopy" type="button"><span id="mcpCopyT">کپی</span></button></div>
  <div class="steps"><span id="st1">۱ · آدرس رو کپی کن</span><span id="st2">۲ · توی کلاینت MCP بذار</span><span id="st3">۳ · بدون کلید وصل شو</span></div>
  <div class="backrow"><a class="back" id="backHome" href="https://divar-mcp.mmdju2.workers.dev/">بازگشت به صفحه اصلی</a></div>
</main>
<script>
  var __mx = -999, __my = -999;
  (function () {
    var cv = document.getElementById("bg"), cx = cv.getContext("2d");
    var W = 0, H = 0, GAP = 24, cols = 0, ox = [], oy = [];
    var DPR = Math.min(window.devicePixelRatio || 1, 2);
    var coarse = matchMedia("(pointer: coarse)").matches;
    var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    var force = 4;
    function kick(n) { force = Math.max(force, n || 4); }
    function size() {
      W = innerWidth; H = innerHeight;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      cx.setTransform(DPR, 0, 0, DPR, 0, 0);
      cols = Math.ceil(W / GAP);
      var n = cols * Math.ceil(H / GAP), i;
      ox = []; oy = [];
      for (i = 0; i < n; i++) { ox[i] = 0; oy[i] = 0; }
      kick(4);
    }
    size(); addEventListener("resize", size);
    addEventListener("orientationchange", function () { setTimeout(size, 50); });
    var lx = -1000, ly = -1000;
    var lastT = 0, lastB = 0, lastL = 0, lastR = 0, lastDark = null;
    try {
      new MutationObserver(function () { kick(5); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    } catch (e) {}
    ["darkB", "langB"].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener("click", function () { kick(6); });
    });
    (function frame() {
      requestAnimationFrame(frame);
      var mb = document.querySelector(".sub").getBoundingClientRect();
      var darkBg = document.body.classList.contains("dark");
      if (darkBg !== lastDark) { lastDark = darkBg; kick(5); }
      if (Math.abs(mb.top - lastT) > 1 || Math.abs(mb.bottom - lastB) > 1 || Math.abs(mb.left - lastL) > 1 || Math.abs(mb.right - lastR) > 1) {
        lastT = mb.top; lastB = mb.bottom; lastL = mb.left; lastR = mb.right;
        kick(3);
      }
      var i, moved = (__mx !== lx || __my !== ly);
      lx = __mx; ly = __my;
      if (!moved && force <= 0) {
        var settled = true;
        for (i = 0; i < ox.length; i++) {
          if (ox[i] > 0.06 || ox[i] < -0.06 || oy[i] > 0.06 || oy[i] < -0.06) { settled = false; break; }
        }
        if (settled) return;
      }
      if (force > 0) force--;
      var mT = mb.top - 14, mB = mb.bottom + 14, mL = mb.left - 24, mR = mb.right + 24;
      cx.clearRect(0, 0, W, H);
      var idx = 0, y, x;
      for (y = GAP / 2; y < H; y += GAP) {
        for (x = GAP / 2; x < W; x += GAP) {
          var tx = 0, ty = 0;
          if (!calm && __mx > -500) {
            var ddx = x - __mx, ddy = y - __my, d = Math.sqrt(ddx * ddx + ddy * ddy);
            if (d < 90 && d > 1) { var f = (1 - d / 90) * 10; tx = ddx / d * f; ty = ddy / d * f; }
          }
          var px = ox[idx] + (tx - ox[idx]) * 0.2, py = oy[idx] + (ty - oy[idx]) * 0.2;
          ox[idx] = px; oy[idx] = py; idx++;
          var inMain = (x + px > mL && x + px < mR && y + py > mT && y + py < mB);
          var RR = coarse ? 1.7 : 1.35;
          if (darkBg) cx.fillStyle = inMain ? (coarse ? "rgba(255,255,255,.11)" : "rgba(255,255,255,.09)") : (coarse ? "rgba(255,255,255,.18)" : "rgba(255,255,255,.13)");
          else cx.fillStyle = inMain ? (coarse ? "rgba(0,0,0,.14)" : "rgba(0,0,0,.12)") : (coarse ? "rgba(0,0,0,.24)" : "rgba(0,0,0,.18)");
          cx.beginPath(); cx.arc(x + px, y + py, RR, 0, 7); cx.fill();
        }
      }
    })();
  })();
  (function () {
    if (matchMedia("(pointer: coarse)").matches || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var dx = document.getElementById("fdot");
    var shown = false;
    addEventListener("pointermove", function (e) {
      __mx = e.clientX; __my = e.clientY;
      if (!shown) { shown = true; document.body.classList.add("follow-on"); }
      dx.style.transform = "translate(" + (e.clientX - 5) + "px," + (e.clientY - 5) + "px)";
    }, { passive: true });
    document.addEventListener("mouseleave", function () { shown = false; document.body.classList.remove("follow-on"); __mx = -999; __my = -999; });
  })();
  (function () {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var t = null;
    function touch(e) {
      var th = e.changedTouches && e.changedTouches[0];
      if (!th) return;
      if (e.target && e.target.closest && e.target.closest("a,button")) return;
      __mx = th.clientX; __my = th.clientY;
      if (t) clearTimeout(t);
      t = setTimeout(function () { __mx = -999; __my = -999; }, 600);
    }
    addEventListener("touchstart", touch, { passive: true });
    addEventListener("touchmove", touch, { passive: true });
  })();
  setTimeout(function () {
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      document.querySelector("h1").classList.add("shimmer");
      var mn = document.querySelector("main");
      mn.classList.add("synced");
      var t0 = performance.now();
      (function swLoop() {
        var t = ((performance.now() - t0) % 3200) / 3200;
        mn.style.setProperty("--sw", t.toFixed(4));
        requestAnimationFrame(swLoop);
      })();
    }
  }, 1800);
  document.querySelector(".sub").style.animation = "none";
  document.querySelector(".sub").style.opacity = "1";
  document.querySelectorAll(".backrow a, .endpoint button, .topbar button").forEach(function (a) {
    a.addEventListener("click", function () {
      try { if (navigator.vibrate && !matchMedia("(prefers-reduced-motion: reduce)").matches) navigator.vibrate(10); } catch (e) {}
    });
  });
  document.getElementById("mcpCopy").addEventListener("click", function () {
    var u = "https://divar-mcp.mmdju2.workers.dev/mcp";
    var t = document.getElementById("mcpCopyT");
    var back = t.textContent;
    var okT = document.documentElement.lang === "en" ? MCPCOPED_EN : MCPCOPED_FA;
    function done(ok) { t.textContent = ok ? okT : back; setTimeout(function () { t.textContent = back; }, 1600); }
    if (navigator.clipboard) { navigator.clipboard.writeText(u).then(function () { done(true); }, function () { done(false); }); return; }
    var i = document.createElement("input"); i.value = u; document.body.appendChild(i); i.select();
    try { document.execCommand("copy"); done(true); } catch (err) { done(false); }
    document.body.removeChild(i);
  });
  var SUB_FA = "این آدرس مخصوص اتصال دستیار هوشمنده، نه مرورگر.", SUB_EN = "This address is for your AI assistant, not the browser.";
  var BACK_FA = "بازگشت به صفحه اصلی", BACK_EN = "Back to home";
  var MCPCOPY_FA = "کپی", MCPCOPY_EN = "Copy", MCPCOPED_FA = "کپی شد", MCPCOPED_EN = "Copied";
  var ST1_FA = "۱ · آدرس رو کپی کن", ST1_EN = "1 · Copy the address";
  var ST2_FA = "۲ · توی کلاینت MCP بذار", ST2_EN = "2 · Paste it in your MCP client";
  var ST3_FA = "۳ · بدون کلید وصل شو", ST3_EN = "3 · Connect, no key needed";
  var isEn = false;
  document.getElementById("langB").addEventListener("click", function () {
    isEn = !isEn;
    var L = document.documentElement;
    L.lang = isEn ? "en" : "fa";
    L.dir = isEn ? "ltr" : "rtl";
    document.title = isEn ? "MCP · Divar MCP" : "MCP · Divar MCP";
    document.getElementById("langB").textContent = isEn ? "FA" : "EN";
    document.getElementById("mcpSub").textContent = isEn ? SUB_EN : SUB_FA;
    document.getElementById("mcpCopyT").textContent = isEn ? MCPCOPY_EN : MCPCOPY_FA;
    document.getElementById("st1").textContent = isEn ? ST1_EN : ST1_FA;
    document.getElementById("st2").textContent = isEn ? ST2_EN : ST2_FA;
    document.getElementById("st3").textContent = isEn ? ST3_EN : ST3_FA;
    document.getElementById("backHome").textContent = isEn ? BACK_EN : BACK_FA;
    document.getElementById("darkT").textContent = isEn ? (document.body.classList.contains("dark") ? "Light" : "Dark") : (document.body.classList.contains("dark") ? "روشن" : "تیره");
  });
  try {
    if (localStorage.getItem("divar-dark") === "1") document.body.classList.add("dark");
    else if (!localStorage.getItem("divar-dark") && matchMedia("(prefers-color-scheme: dark)").matches) document.body.classList.add("dark");
  } catch (e) {}
  function syncDarkT() { document.getElementById("darkT").textContent = document.documentElement.lang === "en" ? (document.body.classList.contains("dark") ? "Light" : "Dark") : (document.body.classList.contains("dark") ? "روشن" : "تیره"); try { document.getElementById("tcm").content = document.body.classList.contains("dark") ? "#101014" : "#e9e9ef"; } catch (e) {} }
  syncDarkT();
  document.getElementById("darkB").addEventListener("click", function () {
    document.body.classList.toggle("dark");
    try { localStorage.setItem("divar-dark", document.body.classList.contains("dark") ? "1" : "0"); } catch (e) {}
    syncDarkT();
  });
</script>
</body>
</html>
`;

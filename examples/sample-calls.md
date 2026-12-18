# Sample conversations (copy-paste)

Nine flows that show what the server is good at. Each one is **user asks → agent calls → user gets**. Prices below are examples from testing, not live quotes; always open the ad URL before acting.

---

## 1. "Pride under 300 million"

User:

> پراید زیر ۳۰۰ میلیون چیه؟

Agent calls:

```json
{ "tool": "find_best_value", "arguments": { "query": "پراید", "budget_toman": 300000000, "limit": 3 } }
```

User gets **2-3 ranked picks** with price, district, photo count, ad URL and a one-line `why` for each. If no honest asking price fits the budget, the response still shows the reachable ads labelled as placeholders and says what the market actually costs.

Why this tool: plain search only walks the pages you ask for. `find_best_value` walks up to 3 pages (stopping earlier at the end of results or once the pool reaches 4× the requested picks), ranks picks by what the budget reaches within 10%-of-median price bands, and fetches one uncapped page of the same search as `market_scale`. A `۱,۰۰۰ تومان` ad is never hidden, but it is labelled with `price_is_placeholder` and `price_note`, ranks after honest asks, and never sets `cheapest_toman`.

---

## 2. "Two-bedroom to rent in Tehran, with parking"

User:

> یه آپارتمان دوخوابه برای اجاره تو تهران می‌خوام، پارکینگ هم داشته باشه، سنش هم کم باشه.

Agent calls:

```json
{
  "tool": "search_ads",
  "arguments": {
    "category": "apartment-rent",
    "rooms": ["دو"],
    "min_size_sqm": 70,
    "parking": true,
    "max_building_age_years": 10,
    "limit": 10
  }
}
```

User gets matching rentals with monthly rent, deposit (ودیعه), size, rooms, district and ad URL. Rent cards carry two independent numbers: `price_toman` is the monthly rent and `deposit_toman` the deposit, each with its own honesty flag when a placeholder fires. An ad whose own title says it is a room in a shared home (`همخونه` / `هماتاقی` / `اجاره اتاق`) comes back with `shared_housing` and a note, and `market_price` keeps those out of a rent median whenever enough whole units remain.

---

## 3. "A villa to rent with parking"

User:

> یه ویلا برای اجاره می‌خوام، پارکینگ داشته باشه.

Agent calls `divar_suggest` first - it reads the rent wording and returns `guessed_category: house-villa-rent` - then:

```json
{
  "tool": "search_ads",
  "arguments": {
    "category": "house-villa-rent",
    "parking": true,
    "min_size_sqm": 200,
    "limit": 10
  }
}
```

`house-villa-rent` takes its own verified family: size, rooms, deposit, monthly rent, parking, balcony, storage, renovated, building age, direction, cooling and heating system, floor type, toilet, hot water and seller type. Rent leaves have no price sort upstream; asking for one comes back in `filters_not_applied` with `sort_note`.

---

## 4. "Which of these two 207s?"

User:

> بین این دو تا ۲۰۷ کدوم؟ `abc123` یا `def456`؟

Agent calls:

```json
{ "tool": "compare_ads", "arguments": { "tokens": ["abc123", "def456"] } }
```

User gets the **price spread side by side** plus **only the specs that differ**; identical rows are dropped. Each ad also carries `expires_at`, `chat_enabled`, `seller_type`, `business_token`, the rental deposit when present, and `vs_set_median_percent`. Placeholder prices cannot drag the set median when at least two honest ads remain.

---

## 5. "Tell me everything about this ad"

User:

> جزئیات این آگهی چیه؟ `xyz789`

Agent calls:

```json
{ "tool": "ad_details", "arguments": { "token": "xyz789", "detail": "compact" } }
```

User gets the compact decision facts: price, city, district, `expires_at`, `has_chat`, `seller_type` and `business_token`, plus the rental deposit when present. With `detail: "full"` (the default) the response adds description, photos, the full `specs` table, `amenities`, `amenities_absent`, `condition_scores`, mined `caption_specs`, tags and map location. Never a phone number.

---

## 6. "Original iPhone 13 in Mashhad, cheapest first"

User:

> ارزون‌ترین آیفون ۱۳ اصل تو مشهد؟

Agent calls:

```json
{
  "tool": "search_ads",
  "arguments": {
    "query": "آیفون ۱۳",
    "category": "mobile-phones",
    "city": "mashhad",
    "originality": "اصل",
    "sort": "cheapest",
    "limit": 5
  }
}
```

User gets cheapest-first listings with district, badges (`boosted` means paid boost, not better) and URLs. `originality` takes `اصل` / `original` or `غیر اصل` / `fake`; phones also accept condition, storage, RAM, colour, SIM slots, instalment, model and seller type. Colours and other enums are resolved against Divar's own option list before anything is sent.

---

## 7. "Swap-only cars from private sellers"

User:

> ماشین معاوضه‌ای از آدم عادی می‌خوام.

Agent calls:

```json
{
  "tool": "search_ads",
  "arguments": {
    "category": "light",
    "exchange": "only_exchanges",
    "seller_type": "personal",
    "limit": 10
  }
}
```

User gets swap-only ads from private sellers with district and URL. The dealer side works too: since November 2026 the car leaf carries a dealership filter, so `"seller_type": "shop"` returns نمایشگاه listings (sent upstream as `car-business`). On goods, `shop` is sent as `marketplace`. A value a leaf does not carry is reported in `filters_not_applied`, never dropped silently.

---

## 8. "Three-bedroom apartment to buy, single-page deed, under 120M per metre"

User:

> آپارتمان سه‌خوابه برای خرید تو تهران می‌خوام، سندش تک‌برگ باشه، هر متر زیر ۱۲۰ میلیون.

`divar_suggest` reads the buy wording and returns `guessed_category: apartment-sell`. Then:

```json
{
  "tool": "search_ads",
  "arguments": {
    "category": "apartment-sell",
    "rooms": ["سه"],
    "deed_type": ["تک‌برگ"],
    "max_price_per_sqm_toman": 120000000,
    "min_size_sqm": 80,
    "sort": "cheapest",
    "limit": 10
  }
}
```

User gets buy listings with price, size, rooms, district and URL. `apartment-sell` accepts deed type, price per square metre, size, rooms, amenities, all the building facts (age, floor, floors in the building, units per floor, renovated, toilet, direction, cooling, heating, floor type, hot water), seller type and sort. A key the leaf rejects is dropped and disclosed in `filters_not_applied` under the parameter name you used.

---

## 9. "Is 600 million fair for this Pride?"

User:

> این پراید ۶۰۰ میلیون می‌ارزه؟ `xyz789`

Agent calls:

```json
{ "tool": "market_price", "arguments": { "token": "xyz789", "max_sample": 48 } }
```

User gets the **median and quartiles of live comparable ads** (the ad's own category, city and title seed the comparison), where the ad sits as a percentile, and a plain verdict (`below_median` / `around_median` / `above_median`). The response states the sample size, what was kept out of the maths, every reading of the same pool in `sample_views`, and that it is **not** Divar's کارنامه appraisal. A placeholder-priced ad gets `position: "unknown"` instead of a verdict.

Why this tool: `compare_ads` answers "which of these two?", `market_price` answers "is this price normal?" against a live sample.

---

## Tips

- Start vague wording with **`divar_suggest`**: it returns real category slugs, city and district ids, a `guessed_category`, and `category_filters` listing the exact `search_ads` parameter names each leaf honours.
- Want more of one search? Pass **`pages: 3`** instead of calling `page+1` by hand; the pages are merged and deduplicated, and the response reports what it walked.
- **Always link the ad URL.** Ads sell fast and prices are negotiable.
- Results are capped (default 10, max 30), `page` goes up to max 50, and `pages` merges up to 5. Ask for more only when needed.
- **No phone numbers.** If the user wants to call, send them the ad URL.

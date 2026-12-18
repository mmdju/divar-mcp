# Tool reference

Input and output reference for all 7 tools. For walkthroughs, see [examples/sample-calls.md](../examples/sample-calls.md).

Every tool is **read-only**, needs **no credentials**, and never returns phone numbers. Prices are in **Toman**; `price_toman: null` means negotiable or no price stated, never 0. List results are capped at **(default 10, max 30)**.

| If the user asks | Call |
|---|---|
| something vague, or a town/category you are unsure about | `divar_suggest` |
| "show me X", "X in Y under Z", a filtered browse | `search_ads` |
| "what is in this ad?" (one token or link) | `ad_details` |
| "compare these" or a shortlist of tokens | `get_ads_batch` then `compare_ads` |
| "best X under Y", "cheapest X" | `find_best_value` |
| "is this a fair price?" | `market_price` |

## Search paging and limits (`search_ads`)

`find_best_value` has its own `limit` (default 3, max 10) and no `page`/`pages`.

- **`limit`**: number of items to return (default 10, max 30).
- **`page`**: 1-based page number (default 1, max 50). Divar only serves page N through the continuation data of pages 1..N-1, so the server walks the earlier pages. A walk fetches page 1 plus at most 5 additional new pages (up to 6 new upstream fetches in one call) and reuses cached pages for free; a short walk is reported in `page_requested` / `page_returned` / `page_note`. `has_next_page` always reflects the last page actually fetched.
- **`pages`**: scan and merge this many pages of 24 into one answer (default 1, max 5), deduplicated by token, under the same per-call fetch budget (a merge returns at most 5 pages). Mutually exclusive with `page` above 1. The response reports `pages_requested`, `pages_returned` and `candidates` (and `pages_note` when the budget stopped it short).
- **`city` / `cities`**: English name (`tehran`, `mashhad`), Persian name, or numeric id; `cities` takes up to 5 at once and is combined with `city`. Default is Tehran. Inputs past the cap are named in `cities_ignored`.
- **Provinces are search scopes**: all 31 provinces work the same way (`city: "khorasan-razavi-province"`, `"خراسان رضوی"`, or id `880`). The response says so in `city_scope_note`, and `divar_suggest` returns provinces in `city_matches` with `level: "province"`.
- **`category`**: a real Divar leaf slug; all **236** categories are addressable. Call `divar_suggest` when unsure. An unknown city is **refused** with the nearest real names. An unknown category is **named in `filters_not_applied` + `category_note`** and the search runs without a category filter, unless that slug was the only search term, in which case the call is refused and the refusal names the slug. `-sale` slugs (`apartment-sale`, `house-villa-sale`, …) fold to their `-sell` leaf automatically; `cars` folds to `light`.
- **Location sanity check**: if none of the returned cards comes from the requested city, the response carries `city_applied: false` and a note instead of pretending the filter worked.

## `divar_suggest`

Turn vague wording into real search terms: category slugs, city and district ids, and a `guessed_category`.

| Param | Type | Required | Notes |
|---|---|---|---|
| `query` | string | yes | What the user typed, e.g. `پراید`, `two-bedroom`, `اجاره ویلا` |
| `city` | string | no | City name or id; default `tehran` |

Returns: `categories` (common entry points with hints), `category_matches` (taxonomy matches for the words), `verticals` (the 10 top-level groups), `cities` (short convenience list), `city_matches`, `neighbourhoods` (district ids), `guessed_category`, and `category_filters`.

`category_filters` maps each filter-capable leaf to the **search_ads parameter names** it honours (for example `deed_type`, `min_price_per_sqm_toman`, `seller_type`, `min_credit_toman`, `cooling_system`). Universal inputs (`query`, `city`/`cities`, `category`, `districts`, price ranges, `only_photo`, `pages`) are not repeated there.

## `search_ads`

Search listings and return compact cards: token, title, price in Toman (plus deposit on rentals), district, badges, `has_video`, URL, and honesty flags where they apply.

### Common parameters

| Param | Type | Notes |
|---|---|---|
| `query` | string | Free text, Persian or English (`پژو 206`, `iphone 13`). |
| `category` | string | Leaf slug, e.g. `light`, `mobile-phones`, `apartment-rent`, `apartment-sell`. |
| `city` / `cities` | string / string[] | One name/id or up to 5. Default Tehran. |
| `districts` | (string\|number)[] | District ids from `divar_suggest`; numbers from `neighbourhoods` work as-is. |
| `min_price_toman` / `max_price_toman` | number | Price window in Toman. Ads with no price do not pass a price filter. |
| `only_photo` | boolean | Sent upstream (`has-photo`) and checked on the returned cards. |
| `only_video` | boolean | Filters the fetched page: Divar's API has no server-side video filter. |
| `sort` | string | `newest` · `cheapest` · `most_expensive`. Needs a category whose leaf carries a sort filter. An invalid value is disclosed, never sent. |
| `exchange` | string | `only_exchanges` · `exclude_exchanges`. Leaves that carry it: goods, electronics, `mobile-phones`, `mobile-tablet`, `light`, `vehicles` and `motorcycles`; real estate has no exchange filter. An invalid value is disclosed. |
| `seller_type` | string | `personal` · `shop` (goods and cars; on cars it means نمایشگاه and is sent as `car-business`) · `marketplace` (goods alias of `shop`) · `real-estate-business` (property leaves only; cars carry `business-type` but not this option, so it is disclosed as not applied rather than sent as a 400). Invalid values are disclosed. |
| `limit` | number | Default 10, max 30. |
| `page` | number | Default 1, max 50. |
| `pages` | number | Default 1, max 5; merge pages 1..N. |

### How filter disclosure works

Every category has its own verified allow-list of filters. A parameter a leaf cannot carry is **never sent**; it comes back in `filters_not_applied` under the input name you used, with a `filters_note` naming the leaves that do support it. An enum value that matches no option is also disclosed, with `options_note` listing the accepted values. Sort, exchange, seller type and brand model carry their own notes (`sort_note`, `exchange_note`, `seller_type_note`, `brand_model_note`).

Enum values accept either the Persian wording shown on divar.ir or the raw upstream key (`تک‌برگ` or `single_page`).

### Homes and property

Leaves with filters: rent leaves (`apartment-rent`, `house-villa-rent`, `office-rent`, `shop-rent`, `commercial-rent`, `industry-agriculture-business-rent`, `residential-rent`) and sale leaves (`apartment-sell`, `house-villa-sell`, `residential-sell`, `commercial-sell`, `office-sell`, `shop-sell`, `plot-old`, `industry-agriculture-business-sell`), plus `real-estate` (seller type only). The parent `residential-rent` / `residential-sell` reject the building-fact family upstream; drop to a concrete leaf for those.

| Param | Type | Works on | Notes |
|---|---|---|---|
| `min_size_sqm` / `max_size_sqm` | number | All home/property leaves above except `real-estate` | Area in square metres. |
| `rooms` | string[] | `apartment-rent`, `house-villa-rent`, `office-rent`, `residential-rent`, `apartment-sell`, `house-villa-sell`, `office-sell`, `shop-sell`, `industry-agriculture-business-rent`, `industry-agriculture-business-sell` | Persian room-count words: `["بدون اتاق"]`, `["یک"]`, `["دو"]`, `["سه"]`, `["چهار"]`, `["بیشتر"]`. |
| `min_credit_toman` / `max_credit_toman` | number | All rent leaves above | Deposit (rahn) window in Toman. |
| `min_rent_toman` / `max_rent_toman` | number | All rent leaves above | Monthly rent window in Toman. |
| `parking` / `elevator` / `warehouse` / `balcony` | boolean | Verified per leaf; use `category_filters` | True means "must have". `balcony` is not offered on offices or shops; `elevator` is not offered on villas. |
| `min_building_age_years` / `max_building_age_years` | number | `apartment-rent`, `house-villa-rent`, `office-rent`, `industry-agriculture-business-rent`, `apartment-sell`, `house-villa-sell`, `office-sell`, `shop-sell`, `industry-agriculture-business-sell` | Building age (سن بنا) in years. |
| `min_floor` / `max_floor` | number | `apartment-rent`, `office-rent`, `apartment-sell`, `office-sell` | Unit floor; negative numbers mean basement. |
| `min_building_floors` / `max_building_floors` | number | `apartment-rent`, `apartment-sell` | Floors in the building. |
| `min_units_per_floor` / `max_units_per_floor` | number | `apartment-rent`, `apartment-sell` | Flats per floor. |
| `rebuilt` | boolean | `apartment-rent`, `house-villa-rent`, `apartment-sell`, `house-villa-sell` | Renovated units (بازسازی‌شده). |
| `toilet` | string | Same as building-direction family below | `ایرانی` (squat), `فرنگی` (seat), `ایرانی و فرنگی` (squat_seat). |
| `building_direction` | string[] | `apartment-rent`, `house-villa-rent`, `apartment-sell`, `house-villa-sell` | `شمالی` · `جنوبی` · `شرقی` · `غربی` (north/south/east/west). |
| `cooling_system` | string[] | `apartment-rent`, `house-villa-rent`, `apartment-sell`, `house-villa-sell` | `کولر گازی` · `کولر آبی` · `داکت اسپلیت` · `اسپلیت` · `فن کوئل`. |
| `heating_system` | string[] | Same | `بخاری` · `شوفاژ` · `فن کوئل` · `از کف` · `داکت اسپلیت` · `اسپلیت` · `شومینه`. |
| `floor_type` | string[] | Same | `سرامیک` · `پارکت چوب` · `پارکت لمینت` · `سنگ` · `کف‌پوش PVC` · `موکت` · `موزائیک`. |
| `warm_water_provider` | string[] | Same | `پکیج` · `آبگرم‌کن` · `موتورخانه`. |
| `min_price_per_sqm_toman` / `max_price_per_sqm_toman` | number | `apartment-sell`, `house-villa-sell`, `residential-sell`, `commercial-sell`, `office-sell`, `shop-sell`, `plot-old`, `industry-agriculture-business-sell` | Price per square metre in **Toman** (قیمت هر متر). |
| `deed_type` | string[] | `apartment-sell`, `house-villa-sell` | `تک‌برگ` / `single_page` · `منگوله‌دار` / `multi_page` · `قول‌نامه‌ای` / `written_agreement` · `سایر` / `other`. |

`sort` is available on the sale leaves (`apartment-sell`, `house-villa-sell`, `residential-sell`, `commercial-sell`, `office-sell`, `shop-sell`, `plot-old`, `industry-agriculture-business-sell`) and on `light`, `vehicles`, `motorcycles`, `mobile-phones`, `mobile-tablet` and the goods leaves; rent leaves have no price sort upstream. `plot-old` has a `parking` checkbox on the site, but every land result is empty with it on, so the server deliberately does not offer it.

### Cars (`light`, alias `cars`; `vehicles` is a separate leaf with motorcycles, helmets and parts)

| Param | Type | Notes |
|---|---|---|
| `brand_model` | string | Exact model resolved from Divar's own model list (`audi q4` → `Audi Q4 e-tron`). Unknown text falls back to plain text search. |
| `min_mileage_km` / `max_mileage_km` | number | Mileage in km. |
| `body_type` | string[] | `سدان` · `هاچ بک` · `کراس اوور` · `شاسی بلند` · `کوپه` · `کروک` · `وانت` · `ون` · `مینی ون` · `استیشن` (or `sedan` · `hatchback` · `crossover` · `suv` · `coupe` · `convertible` · `pickup` · `van` · `minivan` · `wagon`). |
| `color` | string | Persian body colour (`سفید`, `مشکی`, `نوک‌مدادی`, …); resolved against the site's colour list. |
| `fuel_type` | string[] | `بنزین` · `گازوئیل` · `برقی` · `هیبرید` · `پلاگین هیبرید` · `دوگانه‌سوز شرکتی` · `دوگانه‌سوز دستی`. |
| `gearbox` | string | `دنده‌ای` (manual) or `اتوماتیک` (automatic). |
| `chassis_status` | string | `هر دو سالم و پلمب`, `عقب رنگ‌شده`, `جلو رنگ‌شده`, `هردو ضربه‌خورده`, `هردو رنگ‌شده`, … |
| `motor_status` | string | `سالم` · `نیاز به تعمیر` · `تعویض شده`. |
| `body_status` | string[] | `سالم و بی‌خط و خش` · `خط و خش جزیی` · `صافکاری بی‌رنگ` · `رنگ‌شدگی، در چند ناحیه` · `دوررنگ` · `تمام‌رنگ` · `تصادفی` · `اوراقی`. |
| `brand_model_manufacturer_origin` | string[] | `داخلی` · `وارداتی` · `مونتاژ`. |
| `min_insurance_months` / `max_insurance_months` | number | Third-party insurance months remaining. |
| `min_model_year` / `max_model_year` | number | Model year (e.g. `1402`, `1403`). |
| `installment` | boolean | Instalment sale (نقد و اقساط); also phones. |
| `seller_type` | string | `personal` or `shop` (نمایشگاه, sent as `car-business`). |
| `sort`, `exchange` | string | As in the common table. |

### Phones and tablets

| Param | Type | Notes |
|---|---|---|
| `brand_model` | string | `mobile-phones` only: exact model from Divar's list. |
| `condition` | string | `new` · `like-new` · `used` · `repair-needed` or the site's Persian labels (`نو`, `در حد نو`, `کارکرده`, `نیازمند تعمیر`) on `mobile-phones` and `mobile-tablet`; an invalid value is disclosed. |
| `min_storage_gb` / `max_storage_gb` | number | `mobile-phones` only: internal storage window in GB. Picks from the site's actual options (`512MB`, `1GB` … `640GB`, `1TB`); a range matching none is disclosed. |
| `min_ram_gb` / `max_ram_gb` | number | `mobile-phones` only: RAM window in GB, from the site's options (`512MB`, `1GB` … `18GB`); a range matching none is disclosed. |
| `color` | string | `mobile-phones` only for phones; Persian base colour, validated against the site's list (an unknown colour is disclosed with the full list). |
| `sim_slots` | string | `mobile-phones` only: `1` · `2` · `3+` (`3` and `+3` also map to `+3`); anything else is disclosed. |
| `installment` | boolean | `mobile-phones` only: instalment sale. |
| `originality` | string | `mobile-phones` only: `اصل` / `original` or `غیر اصل` / `fake`. |
| `seller_type`, `exchange`, `sort` | string | `mobile-phones`, `mobile-tablet`, `electronic-devices`, `computers`, `laptops`. |

### Price and rental honesty

Divar has no "price on request" field, so sellers type a placeholder number instead: `۱,۰۰۰ تومان` (the cheapest pages of cars and phones are full of these), a repeated digit such as `۱۱۱,۱۱۱,۱۱۱`, or an integer-limit value. Those ads are **kept and labelled**, never hidden:

- `price_is_placeholder`, `price_placeholder_kind` (`typed_thousand` · `repeated_digits` · `sentinel_number` · `far_below_market`), `price_note`. On `search_ads` cards, full `ad_details` and `compare_ads` these three keys are always present (`false` / `null` when no signal fired); `get_ads_batch` and compact `ad_details` include them only when one did.
- `price_reading` appears only when a signal fired: `read` (`ask_on_request` or `suspect`), `strength` (`certain`, `strong`, `weak`) and `because[]`. Shape signals carry their `rule`; market signals (`far_below_market`) additionally carry the median, sample size, share and 5% threshold they were judged against.
- A page summarises them in `placeholder_price_ads`, `placeholder_price_kinds`, `placeholder_price_note`.
- Placeholders never set a median or `cheapest_toman` while enough honest ads remain: at least 2 in `compare_ads`, at least 5 in `market_price`, and at least 4 on a `market_scale` page. A thinner sample keeps them in the maths and the response says so.

Rent cards carry two independent numbers: `price_toman` is the **monthly rent**, and `deposit_toman` is the deposit (ودیعه). `price_is_placeholder` describes the rent line; the deposit's own pair (`deposit_is_placeholder` / `deposit_note`) appears **only when it fires**. A small deposit beside a big rent is a real product (ودیعه کم، اجاره بالا), so deposits are judged by shape only.

A rent ad whose own title says it is a room in a shared home (`همخونه` / `همخانه` / `هماتاقی` / `هماتاق` / `اجاره اتاق` / `اتاق از واحد` / `اتاق مجرد` / `اتاق برای اجاره`) carries `shared_housing` + `shared_housing_note` (present only when the title says so). It stays in every list; `market_price` leaves it out of the median while at least five honestly priced whole units remain.

### Deliberately absent filters

Probed and found ineffective on the public endpoint: urgent-only search, non-negotiable, server-side video-only, shop-only listing search, and `recent_ads` (advertised by Divar's own filter endpoint, returns an identical page). A list of one business's ads is not reachable without login (`divar.ir/pro/<ref>` answers 403 anonymously). Anything not in this reference and not offered by `category_filters` should be probed value-level before it is wired; a status 200 alone proves nothing because Divar silently ignores unknown keys.

## `ad_details`

Everything about one ad: price, description, specs, photos, tags, map location, expiry, chat flag and seller identity. **Never includes a phone number.**

Price comes from the ad's own spec rows (`قیمت پایه` for cars, `قیمت` for phones, `اجارهٔ ماهانه` for rentals); `price_source` names the source (`jsonld`, `list row '…'`, or `webengage.price`). A deposit row is never treated as a price: a full-mortgage rental (`رهن کامل`) has `price_toman: null`, while a rental with both lines reports `price_toman` (monthly rent), `monthly_rent_toman` and `deposit_toman` separately.

- `specs`: the spec table (mileage, model year, colour, size, rooms, price row, …).
- `amenities` / `amenities_absent`: amenity rows split by whether the ad says it has them or says "ندارد / بدون".
- `condition_scores`: Divar's own vehicle condition assessment (engine, chassis, body, gearbox).
- `caption_specs` (full lane only): specs mined from the free-text caption, each with `key`, `label`, `value`, `quote`. Official specs always win; present only when something was mineable.
- `expires_at` (`seo.unavailable_after`), `chat_enabled` (same source as `has_chat`), `seller_type` / `business_token` (Divar's raw `business_type` / `business_ref`; `business_token` is `null` for private sellers).
- `category_path` (upstream slugs), `breadcrumb` (Persian names), `category_name_fa`, `district_slug`, `brand_model`, `thumbnail`.
- `has_chat` and `chat_enabled` carry the same value on this lane. `badges`, `has_video` and `time_ago` are **omitted** because they exist only on search rows.
- `contact_uuid` is deliberately never returned.

| Param | Type | Required | Notes |
|---|---|---|---|
| `token` | string | yes | Ad token from a card or the letters after `divar.ir/v/`. |
| `detail` | string | no | `compact` returns only decision facts: token, title, price, `negotiable`, city, district, url, contact note, `expires_at`, `has_chat`, `seller_type`, `business_token`, deposit (with its flag when present), placeholder-price flags when present, `shared_housing` when present. Default `full`. |

## `get_ads_batch`

Cards for up to 10 tokens in one call, for building a shortlist before `compare_ads`. Each card carries token, title, price, `negotiable`, up to 12 specs and 12 tags, city, district, url, the price-honesty fields, `expires_at`, `chat_enabled`, `seller_type`, `business_token`, and - for rentals - `deposit_toman` with its flag and `shared_housing` when the title says so.

Token outcomes are kept apart: `invalid_tokens` (not token-shaped; the caller's typo), `missing_tokens` (sold, removed, or a 404), `partial_failures` (throttle or network; retry later). A throttle is never reported as sold. All-invalid tokens fail as a usage error.

| Param | Type | Required | Notes |
|---|---|---|---|
| `tokens` | string[] | yes | 1 to 10 tokens; duplicates are fetched once. |

## `compare_ads`

Compare 2 to 5 ads: price spread, the differing specs, and what each ad looks like beside the others. Spec rows identical across all ads are dropped.

- `ads[]`: token, title, price, `negotiable`, specs, tags, city, district, url, price-honesty fields (including `price_reading` when present), `expires_at`, `chat_enabled`, `seller_type`, `business_token`, rental deposit (with flag when present), `shared_housing` when present, and `vs_set_median_percent` (null for a placeholder or unpriced ad).
- `set_median_toman`: the middle of **these few ads only** - not a market price; `set_median_note` says to call `market_price` for that. `price_spread_toman`, `price_spread_percent`, `cheapest_token`, `priciest_token`.
- Placeholder prices do not drag the median when at least two honestly priced ads remain; `set_median_views` carries `as_fetched` and `honest_asks` with `left_out_ads`, and `placeholder_price_tokens` names the flagged ones.
- `spec_differences`: only the spec rows that differ, with the value and token(s) holding each value.
- `invalid_tokens`, `missing_tokens`, `partial_failures` use the same split as `get_ads_batch`. Fewer than 2 live ads is an error naming each token's problem.

| Param | Type | Required | Notes |
|---|---|---|---|
| `tokens` | string[] | yes | 2 to 5 tokens. |

## `market_price`

Answer "is this price normal?" for one ad (`token`) or a market (`category`). It fetches live comparable ads and reports arithmetic you can redo by hand.

- Scope: same category and city (or cities), optional `brand_model`, and an explicit `query` or - when pricing a token - the ad's own title first. If the title yields fewer than 8 priced ads, the sample widens to the whole category (`comparison_term_widened` + `comparison_term_note`).
- `sample`: `priced_ads`, `min_toman`, `p25_toman`, `median_toman`, `p75_toman`, `max_toman`, plus `negotiable_ads_excluded`, `unpriced_ads_excluded`, `placeholder_prices_excluded` and, on rent searches, `shared_housing_excluded` when it fires.
- Placeholder prices - fake shapes that need no sample (a typed `۱,۰۰۰`, a repeated digit, a sentinel) and numbers under 5% of the sample median - are kept out of the maths while at least five honestly priced ads remain, and shown in `sample_ads_placeholder_prices` with their own flags and `price_reading`.
- Rent medians are built from whole units whenever at least five honestly priced whole units remain; room shares are listed in `sample_ads_shared_housing`.
- `sample_views` appears when at least one cut changed the pool and publishes the same pool under each relevant reading (`as_fetched`, `honest_asks`, `whole_units`, `honest_whole_units`), with `left_out_ads`; `sample_view_used` names the reading behind `sample`, `sample_views_left_out` names up to 5 dropped tokens per cut, and `sample_views_note` explains the views.
- `comparison`: for a priced token, `vs_median_percent`, `percentile`, `position` (`below_median` / `around_median` / `above_median`, ±10% band) and a plain `read`. For a negotiable, unpriced, رهن کامل, or placeholder-priced token, `position: "unknown"` with the reason; a placeholder never gets a verdict.
- `enough_comparables` is `false` below 8 priced ads, with `thin_sample_note`. On a non-empty sample `not_an_appraisal` states that this is the median of fetched ads, not Divar's کارنامه appraisal. When no priced ad is found the response is `{ ...scope, sample: null, enough_comparables: false, note }` with no `not_an_appraisal` or `thin_sample_note`. Rent categories add `metric_note` explaining that the compared number is the monthly rent, not the deposit.
- When a token is priced, `ad` carries the target's own facts: token, title, price, negotiable, city, district, url, deposit, placeholder flags and `price_reading` when present.
- Extras: `sample_ads_cheapest`, `sample_ads_near_median`, `scope` (`category`, `category_path`, `city`, `comparison_term`, `comparison_term_source`, `pages_walked`).

| Param | Type | Required | Notes |
|---|---|---|---|
| `token` | string | no | Ad to price; its category, city and title seed the comparison. |
| `category` | string | no | Required when there is no `token`. |
| `city` / `cities` | string / string[] | no | Defaults to the ad's own city, else Tehran; up to 5 with `cities`. |
| `query` | string | no | Explicit comparison term; overrides the ad title. |
| `brand_model` | string | no | Cars/phones only; reported in `brand_model_not_applied` elsewhere. |
| `max_sample` | number | no | Target number of priced comparables (default 48, minimum 8, max 96, across at most 4 pages; the last page can overshoot). |

## `find_best_value`

Answer "what is the best X I can buy under Y Toman?". It walks up to 3 search pages (stopping earlier at the end of results or once the pool reaches 4× the requested picks), keeps what fits the budget, and ranks by what the budget actually reaches.

- `picks[]` (0 to `limit` entries): cards with an added `why[]` line (price, budget share, photos, chat, video, badges, district). Picks are ordered by price band (bands are 10% of the market median wide; inside a band the chaseable listing wins over a one-photo store ad), then placeholders, then - only with `include_negotiable: true` - negotiable ads with `price_toman: null`.
- `in_budget`, `honestly_priced_in_budget`, `cheapest_toman` (the floor of the honestly priced pool, never a placeholder), `picks_note` when there are at least two honest picks.
- `market_scale`: one page of the same search **without** the price cap, fetched only for scale: `priced_ads`, `min_toman`, `median_toman`, `max_toman`, `view_used`, and `views` (`as_fetched` / `honest_asks`) when the two readings differ.
- Placeholder prices are labelled, ranked after honest asks, and never set `cheapest_toman`. If no honest price fits the budget, `picks` still holds the reachable ads with a `budget_note` explaining what the market actually costs.
- `category` is validated before any request; an unknown slug is a usage error naming `divar_suggest`, and an ambiguous one lists the candidate leaves.

| Param | Type | Required | Notes |
|---|---|---|---|
| `query` | string | yes | E.g. `پراید`, `two-bedroom apartment`. |
| `budget_toman` | number | yes | Maximum price in Toman. |
| `city` / `cities` | string / string[] | no | Default Tehran; up to 5 with `cities`. |
| `category` | string | no | Slug to narrow the hunt. |
| `limit` | number | no | Picks to return (default 3, max 10). |
| `include_negotiable` | boolean | no | Also surface توافقی ads, ranked last with `price_toman: null` (default false). |

## Prompts

| Prompt | Arguments | Renders into |
|---|---|---|
| `compare-ads` | `tokens` (comma-separated, required) | `get_ads_batch` → `compare_ads`, with price spread, real differences and URLs. |
| `best-under-budget` | `thing`, `budget` (required), `city` (optional) | `divar_suggest` → `find_best_value`, ending with a shortlist of URLs. |

## Resources

Read-only `divar://` JSON resources:

- `divar://cities` - every city and province: `by_id`, `by_slug`, `by_name_fa`, and `provinces` (name → `{id, slug}`).
- `divar://cities-fa` - Persian name → city id only.
- `divar://categories` - the whole tree: slug → `{ name, parent, depth }`.
- `divar://category-filters` - `params` (caller-facing `search_ads` parameter names per leaf and alias) and `upstream_keys` (the Divar keys those parameters send).
- `divar://category-filters/{slug}` - one leaf or alias: `{ category, params, filter_keys }` plus `canonical` when an alias (`cars`, `apartment-sale`, `industry-agriculture-business-sale`, …) was requested.

## Response envelope

Every tool response carries `attribution` (data source, not affiliated with Divar).

- **Location disclosures** (search, suggest, market_price, find_best_value, resources): `city_ids_used`, `city_defaulted`, `city_scope_note` for provinces, `city_resolved` + `unknown_cities` + `city_note` when part of the input did not resolve, `cities_ignored` past the 5-city cap, and `city_applied: false` + `city_applied_note` when none of the returned ads comes from the requested city.
- **`search_ads`**: `items`, `returned`, `candidates`, `page`, `has_next_page`, optional `note`, `query_retried` + `query_used`, the disclosure fields (`filters_not_applied`, `filters_note`, `options_note`, `range_note`, `sort_note`, `exchange_note`, `seller_type_note`, `brand_model_note`, `category_note`), paging fields (`page_requested`, `page_returned`, `page_note`, `pages_requested`, `pages_returned`, `pages_note`), placeholder summaries (`placeholder_price_ads`, `placeholder_price_kinds`, `placeholder_price_note`) and `shared_housing_ads` + `shared_housing_note`. An empty search returns `{ items: [], returned: 0, message, suggestion, ...city/filter disclosures }` without `candidates`, `page` or `has_next_page`.
- **`divar_suggest`**: `query`, `categories`, `category_matches`, `verticals`, `cities` (short list), `city_matches`, `neighbourhoods`, `guessed_category`, `category_filters` (leaf and alias → `search_ads` parameter names), `filter_help`, category/city counts and notes (`cities_note`, `categories_note`).
- **`find_best_value`**: `picks`, `in_budget`, `budget_toman`, `honestly_priced_in_budget`, `cheapest_toman`, `picks_note`, `budget_note`, `market_scale` + `market_scale_note`, `placeholder_price_ads` + `placeholder_price_note`, `negotiable_included`, city disclosures and `note`.
- **`market_price`** is described above; the empty-sample shape is `{ ...scope, sample: null, enough_comparables: false, ...city disclosures, note }`.

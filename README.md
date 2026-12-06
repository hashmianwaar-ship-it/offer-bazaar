# Offer Bazaar: Pakistan

Pakistan's store offers, bank card discounts and fuel prices in one place, in English and Urdu. Built from the Offer Souq (UAE) code.

- `index.html`: the shopper app (offers, deals, compare and best basket, card offers, petrol prices and stations, shopping list, store portal). Built from `app/` with `python3 scripts/build_site.py`. Lists are saved in each visitor's browser.
- `data.json`: stores, flyers, offers and the store pages to read (`sources`).
- `card-offers.json`, `fuel.json`, `prices.json`: bank card discounts, today's petrol and diesel prices, and everyday shelf prices.

## What refreshes, and when

| Workflow | When (Pakistan time) | What it does |
|---|---|---|
| Refresh offers (`refresh.yml`) | Daily 06:23 | Reads every page in `data.json` → `sources` through Apify Web Fetch (Carrefour Pakistan deal pages, Al-Fatah sale collections), keeps discounted products, records price drops, ends offers no longer listed. Then bank card offers, OGRA fuel prices and Open Food Facts photos. Rebuilds `index.html`. |
| Store branches, local directory and areas (`branches.yml`) | Mondays 03:41 | From OpenStreetMap, for 11 cities: chain branches and petrol stations (`branches-pk.mjs`), and every named local business by type: kiryana and grocery shops, bakeries and mithai, pharmacies, restaurants, salons, laundries, car washes, gyms, clinics, tailors, repair shops, vets, travel agents and entertainment (`osm-pk.mjs` → `services/`), plus neighbourhood names for the area picker (`areas.json`). No token needed. |
| Probe stores (`probe.yml`) | By hand | Checks the candidate stores in `scripts/shopify-candidates.json` for a public product list. Add any that answer as sources. |

Every source respects the site's robots.txt. Pages are fetched directly from GitHub first (free); Apify is used only when a site blocks that or needs a renderer (Carrefour, Naheed, OGRA's PDFs), about 25 pages a day. A daily refresh costs roughly USD 0.02–0.05 in Apify usage.

## Local shops

- `scripts/osm-pk.mjs` lists every named shop on OpenStreetMap by type (the "around you" directory) and saves the kiryana stores, marts, bakeries and pharmacies that list a website or social page to `scripts/local-shops.json`.
- `scripts/discover-pk.mjs` searches Google (Apify Google Search Scraper, about USD 0.5 a run) for each city's grocery, kiryana, pharmacy, bakery, meat and dry-fruit shops, and saves their websites and Facebook/Instagram pages. It needs paid Apify usage; without it the step skips itself.
- `scripts/sites-pk.mjs` turns both into store pages, detects shops running Shopify or WooCommerce and reads their offers daily, and reads each site for its social links. Facebook and Instagram themselves are never fetched.
- Readers: Shopify, WooCommerce, Carrefour Pakistan, METRO, and a general HTML product-card reader (Naheed, DVAGO and similar sites).

## One-time setup

1. **Add your Apify token:** Settings → Secrets and variables → Actions → New repository secret. Name it `APIFY_TOKEN` and paste the token from Apify Console → Settings → API & Integrations (the same one Offer Souq uses). Never put it in a file.
2. **Turn on Pages:** Settings → Pages → Source: *Deploy from a branch*, Branch `main`, folder `/ (root)`.
3. **Run it once:** Actions → Refresh offers → Run workflow, then Actions → Store branches and petrol stations → Run workflow.

## Adding sources

- **A store page:** add an entry under `sources` in `data.json` with `storeId`, `title`, `url` and `cat`. Supported now: Carrefour Pakistan listing pages (`carrefour.pk/mafpak/en/c/…`) and any Shopify store (`https://<store>/products.json?limit=250`, or a collection's `…/collections/<handle>/products.json`). About 30 Pakistani brands are read this way (fashion, shoes, electronics, beauty, baby, home and furniture); to find more, add candidates to `scripts/shopify-candidates.json` and run Probe stores. For a new layout, add a parser to `scripts/parsers.mjs`, with a recorded page in `scripts/fixtures/` to test it. Never add aggregator sites.
- **Bank card offers:** HabibMetro city pages are read daily. For other banks (Bank AL Habib, Meezan, HBL, Alfalah, UBL, MCB…), add rows to `scripts/card-offers-manual.tsv`: bank, venue, city (or `All`), discount %, cap in Rs, conditions, valid-until date, and the bank's own offer page. Rows past their date drop off by themselves.
- **Stores without an online sale page** (Imtiaz, Naheed, METRO, Chase Up, Jalal Sons, Green Valley) are listed with their branches; their offers can come in through the store portal (`#partner`) or a parser for their site.

## Testing offline

```
APIFY_TOKEN=test node --import ./scripts/fixtures/fake-fetch.mjs scripts/card-collect-pk.mjs
```
The fake fetch answers from recorded pages in `scripts/fixtures/`, so parsers can be checked without spending Apify credit.

## Language

English and Urdu (`app/i18n.js`, built by `scripts/build_i18n_pk.py` from `scripts/i18n_pk_en.py` and `scripts/i18n_pk_ur.py`). Product names stay as the store prints them.

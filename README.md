# Pi-hole Slim Card

A Lovelace custom card inspired by the classic Pi-hole dashboard tiles. The more popular full featured Pi-hole card was way too big for what I wanted, so I carefully created this with GPT 5.4 Codex.

![banner](banner.png)

## Features

- Four fixed Pi-hole style widgets:
  - Total Queries
  - Queries Blocked
  - Percentage Blocked
  - Domains on Lists
- Responsive layout with automatic reflow and single-column stacking on narrow screens
- Native Home Assistant more-info support
  - Main tile tap opens the main entity
  - Footer tap opens the sub entity when configured, otherwise the main entity
- Per-tile long-press navigation with Pi-hole-aware defaults
  - Each tile can open its own HTTP(S) URL on hold
  - Relative tile URLs require an HTTP(S) Pi-hole base URL, including the admin path
  - A blank tile URL uses the configured Pi-hole base URL
- Optional footer sub-entity state display
- Unit overrides for both the main value and footer value
- Built-in visual editor
- Optional long-press action that opens your Pi-hole URL
- Optional status switch entity that dims the card when it is `off` or `unavailable`

## Installation
You can install via HACS:

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=inventor7777&repository=ha-pi-hole-slim-card&category=plugin)

Or manually add the card as a Lovelace resource:

- URL: `/path/to/pi-hole-slim-card.js`
- Type: `module`

## Editor Options

Each widget can be configured with:

- Source entity
- Unit override
- Sub entity
- Sub unit override
- Label override
- Icon override
- Tile URL override

Card-wide options:

- Title
- Tile height
- Sub entity size
- Pi-hole URL used as the base for tile URLs and long press
- Status switch entity

## Pi-hole v6 example

Replace the example entity IDs with the ones created by your Home Assistant
Pi-hole integration. A footer `sub_entity` is optional and can point to any
existing HA entity, such as one you created to track queries over the last 24 hours.

```yaml
type: custom:pi-hole-slim-card
title: Pi-hole
pi_hole_url: http://pi.hole/admin
status_switch: switch.pi_hole
size: large
sub_entity_size: medium
sections:
  - key: total_queries
    entity: sensor.pi_hole_dns_queries
    unit: queries
    url: /queries
  - key: blocked_queries
    entity: sensor.pi_hole_ads_blocked
    unit: ads
    url: /queries?upstream=blocklist
  - key: percentage_blocked
    entity: sensor.pi_hole_ads_percentage_blocked
    url: /queries?upstream=blocklist
  - key: total_domains
    entity: sensor.pi_hole_domains_blocked
    unit: domains
    url: /groups-domains
```

With `pi_hole_url: http://192.168.50.2:1080/admin`, a tile URL like `/queries?upstream=blocklist` automatically opens `http://192.168.50.2:1080/admin/queries?upstream=blocklist`.

### Pi-hole v5

Select the **DNS queries today**, **Ads blocked today**, **Ads percentage blocked
today**, and **Domains blocked** entities from your integration. Set the tile
URLs to the PHP routes used by the v5 admin interface.

| Widget | Tile URL |
| --- | --- |
| Total Queries | `/queries.php` |
| Queries Blocked | `/queries.php?type=blocked` |
| Percentage Blocked | `/queries.php?type=blocked` |
| Domains on Lists | `/groups-domains.php` |

*Full disclaimer: This was fully vibe coded by GPT 5.4 Codex. However, I personally use this card and I am happy with it, so I decided to post in case it could help anyone else.*

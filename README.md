[![Join the DecayIndex Discord](https://img.shields.io/badge/dcd.gg%2Fdecayindex%20-%20%235865F2?style=for-the-badge&logo=Discord&logoColor=%23808080&color=%235865F2)](https://dcd.gg/decayindex) [![Download for Windows x64](https://img.shields.io/badge/Windows_x64-Download-0078D4?style=for-the-badge)](https://github.com/vibecodrr/DecayIndex/releases/latest/download/DecayIndex-UK-Windows-x64.zip) [![Android](https://img.shields.io/badge/Android-APK-78AB46?style=for-the-badge)](https://decayindex.co.uk/android.apk)

**DecayIndex** is an invite-only UK urban exploration app for mapping places, sharing research, discussing trips and finding overlooked sites.

![DecayIndex banner](https://github.com/user-attachments/assets/ead20d26-be1d-48d8-a8ae-6bad80aaa1a1)

[Download for Windows](https://github.com/vibecodrr/DecayIndex/releases/latest/download/DecayIndex-UK-Windows-x64.zip) · [GitHub](https://github.com/vibecodrr/DecayIndex) · [Join Discord](https://dcd.gg/decayindex)

**Invite only** · [Request access](https://decayindex.co.uk) online. For the separate Windows research tools, ask the owner for a desktop key on [Discord](https://dcd.gg/decayindex).

## [Open DecayIndex](https://decayindex.co.uk)

Use a one-time invite or select **Request access**. Keep your request code and check the decision in the same browser. An approved code can be entered under **Use an invite code**. Choose a username and save the account key shown once. It signs you in on the web, Windows and Android.

- **Maps** has a community map for all approved members. Private maps are visible to their creators. Shared maps let their owners invite registered usernames, accept or remove editors and manage locations. Editors can add, change and delete pins after accepting.
- **Import markers from a file** previews UK points from KML, KMZ, GPX waypoints, GeoJSON and CSV. Export markers from Google My Maps, Google Earth or Map Marker. Choose a new private map or an existing destination. Files stay on your device. Confirmed points upload in batches. Identical titles and coordinates are skipped. Use up to 5,000 markers and 16 MB per file. Export coordinates if a Google list only contains links. Attached media, custom styles, tracks and folder hierarchy are omitted.
- **Finder** checks public photos, records, map data and local news around the map centre. Save a result to your map. Desktop finder includes extra provider integrations and Deep scan.
- **High Points** searches public viewpoint records and lists visitor climbs. Check official access, restrictions, weather and permissions. Listings do not certify climbability.
- **Forum** supports discussions, replies and moderation. Keep sensitive locations private.
- **Android** uses a signed WebView app (Android 8 or later) with a system file picker. An internet connection is required.

## Desktop finder

Finding out whether a building has fallen into disuse can mean hours of comparing satellite maps, street-level photographs and public records. DecayIndex brings that research together on one interactive map.

Start with **Research** to find local news, geotagged photos, heritage records and mapped signs of disuse. Switch to **Visual** to inspect street photos across an area, including places without published reports. DecayIndex groups nearby results and prioritises recent evidence across the selected area. Open a building to explore its history, compare photographs or save it for later. With AI enabled, you can also get a summary of the evidence, including conflicting clues and gaps in coverage.

**DecayIndex is in early alpha and currently covers the UK only** — England, Scotland, Wales and Northern Ireland.

## Core capabilities

- **Area discovery** — Search by town, postcode or landmark, then draw a boundary to find buildings worth investigating.
- **Satellite and aerial imagery** — Explore a site's surroundings and add your own detailed aerial photographs for AI analysis.
- **Street-level imagery** — Review nearby photographs where available or open Google Street View for a closer look.
- **Historical research** — Compare changes in map records with public information about closures, redevelopment and reuse.
- **AI-assisted analysis** — Ask Gemini to weigh the available evidence for and against abandonment.
- **Saved discoveries** — Keep a list of buildings and return to their locations and reports.

## Important notice

DecayIndex is intended for research and geographical exploration. A building that appears unused may still be occupied, maintained or privately owned. Results cannot establish vacancy, ownership, structural safety or permission to enter.

**Respect private property.** Never enter a building or restricted area without permission.

---

## Run on 64-bit Windows

The Community tab uses your website account. Desktop finder still uses its separate owner-issued desktop key. The following instructions apply to Desktop finder.

1. [Download DecayIndex UK for Windows x64](https://github.com/vibecodrr/DecayIndex/releases/latest/download/DecayIndex-UK-Windows-x64.zip) and extract the entire ZIP into a folder.
2. Open **DecayIndex.exe** and enter your access key. The app runs in its own window using the [Microsoft WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). DecayIndex.cmd provides a browser fallback.
3. Search for a UK town or postcode. Use **Research** and select **Find leads** to see mapped sites and separate news links. For a photo survey switch to **Visual** and choose a 500 m, 1 km, 2 km or 5 km square. You can also draw two opposite corners.
4. In Visual mode choose 3, 6, 12 or 24 photos. Select **Preview street photos** for a manual review or add your own Gemini key and select **Scan street photos**. Open a result to see the source, check Street View, research further or save the location. Saved sites stay on this device. The browser and desktop app use separate profiles.
5. Close the app window to stop the local service. Use one copy at a time. An internet connection is required.

The alpha launcher is self-signed. Windows may display an unknown publisher warning. Verify the ZIP against the SHA-256 on the [release page](https://github.com/vibecodrr/DecayIndex/releases/latest). Do not add the certificate to your trusted roots.

## Deep building scan

1. Choose **Deep scan**, centre the map and start with **500 m**. Select **Prepare inventory**. This screens all returned outlines against map tags and available Google News area headlines. The inventory shows how many buildings have a name or address, only a street, or neither.
2. For Google web results, add a personal [Serper key](https://serper.dev/) in Settings. The Street View and Gemini keys are separate. Review the search count and click **Start**. Two searches run per distinct target, one for disuse and another for history, planning and reuse. This can consume substantial credits. Repeated addresses and unnamed buildings near the same road share searches.
3. Choose **Pause** before closing. Select **Open saved scan** to resume. Opening a report pauses further searches. A query in flight when the app closes may run again. A provider error stops the queue so you can check your key or quota. Results are saved after each completed search. Preparing a new inventory replaces the previous one after confirmation.
4. Filter by disuse clues, history or street context. The list and map show 50 results per page. Check the linked sources and dates before drawing conclusions. Search snippets can refer to another property. A street match is context only. No match means the building's status is unknown.

Deep scan keeps the full inventory returned by the map provider. Map data can omit or combine buildings. If you see an outline-only warning, try a 250 m or 500 m square. In the small-area OSM fallback, a single distinct mapped address inside a building can supply its address. Otherwise an unnamed outline may use a nearby road within 65 m for context. No search runs for unresolved outlines.

## Optional services

Open **API keys** and paste each provider key. Wait for the saved message or press **Done**. On Windows the app encrypts provider keys using current-user DPAPI in `%LOCALAPPDATA%\DecayIndex\providers.dpapi`. Remove a key in settings to forget it. An existing .env value is used as a fallback. The separate private alpha access key remains session-only. Never share an .env file or your provider keys.

| Service | What it adds |
| --- | --- |
| [Google AI Studio](https://aistudio.google.com/apikey) | Gemini 3.1 Flash-Lite analyses evidence and images. Change GEMINI_MODEL to choose another compatible model. |
| [Google Maps Embed API](https://developers.google.com/maps/documentation/embed/get-api-key) | Opens the nearest outdoor Street View panorama automatically when you select a result. Use a separate browser key restricted to Maps Embed API and the local referrer http://127.0.0.1:48731/*. |
| [Serper](https://serper.dev/) | Google web searches for Deep scan. Set SERPER_KEY or use Settings. |
| [Tavily](https://app.tavily.com/) | Searches for historical and current web records near the property. |
| [Mapillary](https://www.mapillary.com/developer) | A client access token enables a nearby street-level image where available. |

Visual mode sends at most one Gemini request per sampled image, up to the selected photo limit. A re-scan prioritises previously unseen views during the same session. Preview mode sends no images to Gemini.

In Research, choose 0, 1, 3, 5 or 10 candidates for automatic checks. Gemini is optional and uses only your own key. With Tavily enabled, Research makes one area search. Selecting Public posts adds one more Tavily search across indexed Reddit, YouTube, Flickr, 28DaysLater and Derelict Places pages. Each reviewed site can use one Gemini request and one Tavily search. Stop prevents further candidates, but a request already sent may finish and incur charges. Check current [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Tavily pricing](https://www.tavily.com/pricing) before enabling billing. Free allowances vary.

After unlocking the app, Research works without additional API keys. It searches Wikimedia Commons captions, nearby Wikipedia articles, OpenStreetMap disuse tags and regional heritage registers where supported. Tavily adds wider web results. An unmatched article remains a link without a pin. Research also retrieves available map edits, satellite context and nearby Wikimedia Commons photographs. Mapillary views are selected by direction, distance and date when available. Gemini can compare the source photo with a Mapillary view. Google Street View runs in a separate [interactive viewer](https://developers.google.com/maps/documentation/embed/embedding-map). Google receives the selected coordinates and browser key for display. The panorama may show a different angle or a nearby road. Without an Embed key, use the external Street View link. DecayIndex never sends Google imagery to Gemini or builds an index from it. See [Google Maps Platform terms](https://cloud.google.com/maps-platform/terms).

## Interpreting results

- **Visual** samples four parts of the selection using Wikimedia Commons and optional Mapillary imagery. It skips obvious disuse captions on Commons and sends the photo without its caption or the site name for the first assessment. This can find clues without known abandonment records. It cannot establish whether a site is undocumented. Coverage and photo dates vary.
- **Flagged** requires a clear exterior, no visible active use reported by the model, and either two distinct signs or major damage such as roof loss. **Any clue** also includes weaker or conflicting evidence. Overgrown gardens, normal shutters, demolition and renovations can be misleading. Pins mark camera locations. Inspect the source before drawing conclusions.

- **Research** searches squares 2, 5, 10 or 15 km across. The first 60 geographically spread leads are shown, with a minimum separation of 40–140 m depending on the area. The limited-coverage filter favours individual map or photo clues with little corroboration in the returned sources. It cannot measure popularity or prove a place is undocumented. Scans also search for disused, boarded-up and vacant buildings and local enforcement headlines. The last 1,000 opened or automatically checked site IDs are remembered locally. On repeat scans those sites and nearby matches within 55 m move down the list and skip automatic checks. Source counts reflect matches before grouping. A photo pin may mark the camera position. Green indicates a lead, amber a heritage risk record and blue an AI report. A historic risk listing does not establish vacancy. Records may predate redevelopment or demolition.
- **Deep scan** covers up to 4 km², under 4 km tall. The selection centre and returned building centres must fall within the bundled approximate UK coastline. Coastal and border locations can be missed.
- In Quick building map, the app requests up to 5,001 map objects and shows the top 500. An explicit abandonment tag ranks above disuse, ruins or vacant shops. Active-use tags lower priority. For equal scores the app rotates through different parts of the area. Blue pins have an AI assessment, green pins indicate positive map signals and white pins are other mapped buildings.
- Large scans can time out. When Overpass is unavailable, areas up to 0.36 km² can fall back to OSM map data without multipolygon relations. All sizes can also use [OpenFreeMap](https://openfreemap.org/) building outlines. These may combine buildings and lack condition tags and edit history. Choose a pin for manual research. Automatic AI review is skipped in this mode. If coverage is patchy, retry at 250 m. Do not automate bulk scans against public servers.
- The Esri aerial basemap is for display only. AI receives 2020 Sentinel-2 regional context, which is too coarse to assess individual roofs. For detail, open a report and attach an aerial or exterior image you are authorised to share, then run Research. Images are resized in the browser.
- Nearby street photos may face away from a building. Wikimedia photos can also be indoor views. Check the linked original, capture date and creator. Edit dates are mapping activity. Search results can be unrelated. AI verdicts are uncalibrated estimates and can be wrong. An unknown result or missing tag says nothing definite about vacancy.

## Privacy and attribution

The hosted community stores accounts, application messages, session hashes, map permissions, shared content, coordinates and forum posts on Cloudflare. Private maps are access-controlled and are not end-to-end encrypted. Sessions last up to 30 days. Account and invite keys are stored as hashes. The access request code stays in browser storage. Map tiles, place searches and finder queries contact public providers. Keep your account key safe and never share someone else's locations without permission. Contact the owner through [Discord](https://dcd.gg/decayindex) for access or deletion requests.

When started, Google web searches send public building names, addresses, street names and localities to Serper. The latest inventory, matched snippets, links and progress stay in local IndexedDB without encryption. Use **Delete scan** to clear them. Saved buildings and provider keys are managed separately.

The local server binds to 127.0.0.1. The official app sends the access key over HTTPS to the project’s Cloudflare Worker, which checks its hash against an owner-managed list. Scans send the bounding box and selected public building tags for ranking. The access key is held in memory for the session. The Worker never receives your optional provider keys. Map providers receive viewport requests, Nominatim receives search terms and reverse lookups, and data sources receive geographic queries. Discovery sends geographic queries to Wikimedia, Overpass and applicable registers. Google News receives the locality and follow-up queries for named leads through its UK RSS feed. Headlines may refer to nearby towns or namesakes. Read the original story and verify current use. Photon receives up to five candidate building names and search bounds. With optional keys, Tavily receives place details, Mapillary receives a search box and Gemini receives building details, available evidence, photos and any attachment. Review each service's terms and data retention before enabling it. Browser storage is local and unencrypted.

- [Historic England Heritage at Risk 2026](https://www.arcgis.com/home/item.html?id=d6277d6a111e4b6a9f1e6fa7a63d3278), [Northern Ireland Historic Environment Division](https://www.arcgis.com/home/item.html?id=55087d0eacda479998b68ed153ef70ce), [Photon](https://photon.komoot.io/), Wikipedia contributors and Wikimedia Commons. Follow individual links for details and reuse terms.
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL, Nominatim and Overpass. [Usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) and its imagery providers. [Sentinel-2 cloudless by EOX IT Services GmbH](https://s2maps.eu/) contains modified Copernicus Sentinel data 2020, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). For non-commercial research.
- [Mapillary contributors](https://www.mapillary.com/) and Wikimedia Commons contributors. See individual linked file pages for attribution and licence details.
- Approximate UK polygon from [Natural Earth via geo-countries](https://github.com/datasets/geo-countries), public domain. [Leaflet](https://leafletjs.com/) 1.9.4 licence in vendor/LICENSE. Node.js runtime licence in NODE-LICENSE.txt. The Windows package includes the WebView2 SDK licence and notices. Vector tile reader licences are in TILES-LICENSE.txt.

## Develop from source

Use Node.js 24 and run these commands from the project root. No package installation is needed.

~~~sh
node --test test.mjs
node server.mjs --open
~~~

Set DECAYINDEX_ACCESS in your environment and run `node smoke.mjs` for an optional authenticated London scan. Never commit a real key. To rebuild the portable ZIP on Windows, place the official x64 Node 24.14.0 node.exe beside build.cmd and run build.cmd. The launcher uses the Windows .NET Framework C# compiler. The desktop build downloads and checks the pinned WebView2 SDK. Set DECAYINDEX_SIGN_CERT to your own code signing certificate thumbprint for optional local signing. Run `npm ci` and `node bundle.mjs` to rebuild the bundled vector tile reader. Keep NODE-LICENSE.txt in sync when changing runtime versions. The ZIP contains only listed runtime files and never .env.

## Service administration

The website uses a separate Worker in community/wrangler.json and a SQLite-backed Durable Object. Its owner sign-in checks the OWNER_HASH secret against the SHA-256 digest of a randomly generated private key. Only the owner account can issue or revoke seven-day invites, approve applications and suspend members. Do not publish signing keys, admin keys or provider credentials. The Android build requires JDK 17, Android platform 35 and build tools 35.0.0. The web bundle for viewpoint fallbacks uses the vector tile dependencies in package.json.

### Desktop alpha

The hosted alpha requires a project key. This applies to the official service and application. Earlier MIT releases remain publicly available. A key can be shared, so issue separate keys and revoke any that leak.

Only the Cloudflare account with management permissions can issue keys for this deployment. The Windows release has no management credentials. In a source checkout, install the admin tools with `npm ci` and sign in with `node owner.mjs login`.

- Run **IssueKey.cmd** or `node owner.mjs issue` to create a key without expiry. Use `node owner.mjs issue 30` for 30 days.
- The tool saves each secret in a separate plain text file in the DecayIndex-Private folder under your Windows user profile. Share only the contents of the intended file privately. The filename without .txt is its ID. Cloudflare stores a SHA-256 hash, never the raw key in KV.
- Use `node owner.mjs list` to list IDs or `node owner.mjs revoke ID` to disable one. Revocation can take time to propagate. Deleting a local file does not revoke a key.
- To host an independent deployment, create a Workers KV namespace in your own account, change the binding ID and service name in wrangler.json, deploy with `npx wrangler deploy`, and update the endpoint in server.mjs. No API for issuing keys is exposed on the public Worker.

## Licence

Copyright © 2026 vibecodrr. [All rights reserved](LICENSE) for new work from v0.5.0 onward. The [MIT terms](LICENSE-MIT-legacy.txt) remain in effect for earlier MIT material. Third-party software, imagery and datasets retain their respective licences and usage restrictions.

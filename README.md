[![Join the DecayIndex Discord](https://img.shields.io/badge/dcd.gg%2Fdecayindex%20-%20%235865F2?style=for-the-badge&logo=Discord&logoColor=%23808080&color=%235865F2)](https://dcd.gg/decayindex) [![Open DecayIndex](https://img.shields.io/badge/Open-DecayIndex-cdfb80?style=for-the-badge)](https://decayindex.co.uk) [![Download for Android](https://img.shields.io/badge/Android-Download_APK-78AB46?style=for-the-badge)](https://github.com/vibecodrr/DecayIndex/releases/latest/download/DecayIndex-Android.apk)

# DecayIndex

[DecayIndex](https://decayindex.co.uk) is a UK urban exploration community. Research the history of a building, keep a private map of your finds, or share photos and field notes with other members.

[![DecayIndex sign-in screen overlooking an old mill](assets/DecayIndex-v6.webp)](https://decayindex.co.uk)

[Open the website](https://decayindex.co.uk) · [Get the latest release](https://github.com/vibecodrr/DecayIndex/releases/latest) · [Join Discord](https://dcd.gg/decayindex) · [GitHub](https://github.com/vibecodrr/DecayIndex)

## Joining the community

**Membership restarted with v0.6.0.** Previous accounts, invite codes and desktop keys have expired. The previous community data is offline. The website works on desktop and mobile. Android 8 and newer can also use the signed [Android app](https://decayindex.co.uk/android.apk), which opens the same live platform. Both need an internet connection. The Windows service has retired.

1. Open a member’s invite link or choose **Request access** on the website. Choose a username and a unique password of at least 12 characters.
2. An invitation signs you in when accepted. With a request, describe why you’d like to join. Once the owner approves it, sign in with the same details. Trying to sign in shows your request status.
3. Select **Invites** to give one person a link. It expires after seven days. You can cancel or replace an unused link. Once someone joins, they receive their own invitation and yours is spent.

## Your profile and photos

Open your profile to choose a cover, avatar, accent colour, display name, region and bio. Your gallery shows recent contributions from the community map and forum. Find people under **Members**, follow their profiles and like forum posts or replies. Use **Account** to change your password and sign out other devices.

Attach up to four photos to a spot, topic or reply. Tap a thumbnail to enlarge it. The app resizes and re-encodes photos before upload. Check for faces, addresses and other identifying details before sharing. Only post material you have permission to share.

## Maps and research

- **Maps** has a community map for approved members, private maps for your own use and shared maps for invited editors. Select a map, then tap a location or use **Pin map centre**. Shared editors must accept before adding, changing or removing spots. Photos follow the same map permissions.
- **Import markers from a file** previews UK points from KML, KMZ, GPX waypoints, GeoJSON and CSV. Export markers from Google My Maps, Google Earth or Map Marker. Choose a new private map or an existing destination. Files stay on your device. Confirmed points upload in batches. Identical titles and coordinates are skipped. Use up to 5,000 markers and 16 MB per file. Export coordinates if a Google list only contains links. Attached media, custom styles, tracks and folder hierarchy are omitted.
- **Finder** compares UK map records, public photographs, local reporting and heritage sources. Open **Research tools** to inspect a smaller area, review imagery and save leads to your map.
- **Deep scan** builds a list of buildings and groups unnamed properties by street where possible. Review the planned search count before starting. Searching for disuse, history and reuse through Serper can use a large number of credits.
- **High Points** covers viewpoints and visitor attractions. Verify current opening times, permission and site conditions with the operator.

A lead can be outdated, refer to another building or describe a place already back in use. Verify the evidence and obtain permission before visiting. Keep sensitive locations off the community map.

## Owner tools

**Admin → Requests** lets the owner review, approve or decline applications. **Members** shows join dates, last activity, session and contribution counts, and invitation history. The owner can edit profiles, end sessions, cancel outstanding invitations, suspend or restore members and moderate discussions.

Use **Ranks** to create, recolour or remove custom badges. Assign multiple ranks from the member’s **Manage** panel. Built-in badges include Owner, Verified, Media, Contributor, Dev and Photographer. Only the owner account has administration permissions.

## Research services and privacy

Basic maps and discovery work without a personal API key. Under **Finder → Research tools → API keys**, optional services include [Serper](https://serper.dev/) for Google results, [Tavily](https://tavily.com/) for web research, [Mapillary](https://www.mapillary.com/) for street photos, [Gemini](https://aistudio.google.com/) for visual evidence and Google Maps Embed for manual Street View review. Google Street View imagery is excluded from Gemini analysis.

Personal provider keys are saved for the browser tab session and sent over HTTPS to the hosted research service. Enabled providers can receive searches, coordinates, building information and selected photos. Check their terms and quotas first. Scan progress can remain in local browser storage. Avoid shared devices.

The Cloudflare service stores profiles, password verifiers, sessions, requests, invitations, permissions, coordinates, photos and community activity. Private maps use server-side access controls and have no end-to-end encryption. Map and search providers receive location queries. Contact the owner on [Discord](https://dcd.gg/decayindex) for account help or data removal.

## Project layout

- [community](community) contains the website, research service and Cloudflare Worker. The Hub Durable Object stores membership, maps and discussions in SQLite. Deployment uses `community/wrangler.json` and private Worker secrets.
- [android](android) contains the Android WebView client and build script. Production signing keys are kept outside this repository.
- [Community tests](community/test.mjs) exercise the API on an isolated local server. The root Worker returns HTTP 410 to retired Windows clients. Older desktop files remain for historical reference.

## Credits

- [Historic England Heritage at Risk 2026](https://www.arcgis.com/home/item.html?id=d6277d6a111e4b6a9f1e6fa7a63d3278), [Northern Ireland Historic Environment Division](https://www.arcgis.com/home/item.html?id=55087d0eacda479998b68ed153ef70ce), [Photon](https://photon.komoot.io/), Wikipedia contributors and Wikimedia Commons. Follow individual links for details and reuse terms.
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL, Nominatim and Overpass. [Usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) and its imagery providers. [Sentinel-2 cloudless by EOX IT Services GmbH](https://s2maps.eu/) contains modified Copernicus Sentinel data 2020, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). For non-commercial research.
- [Mapillary contributors](https://www.mapillary.com/) and Wikimedia Commons contributors. See individual linked file pages for attribution and licence details.
- Approximate UK polygon from [Natural Earth via geo-countries](https://github.com/datasets/geo-countries), public domain. [Leaflet](community/public/leaflet-LICENSE.txt), [tile reader](community/public/TILES-LICENSE.txt), [Manrope](community/public/manrope-LICENSE.txt) and [Space Grotesk](community/public/space-grotesk-LICENSE.txt) credits accompany the website.

## Licence

Copyright © 2026 vibecodrr. [All rights reserved](LICENSE) for new work from v0.5.0 onward. The [MIT terms](LICENSE-MIT-legacy.txt) remain in effect for earlier MIT material. Third-party software, imagery and datasets retain their respective licences and usage restrictions.

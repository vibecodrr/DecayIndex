# DecayIndex UK

[GitHub · vibecodrr/DecayIndex](https://github.com/vibecodrr/DecayIndex) · [Join Discord](https://dcd.gg/decayindex)

DecayIndex helps you research potential disuse of mapped buildings in England, Scotland, Wales and Northern Ireland. Results are leads. They cannot establish occupancy, ownership, structural safety or a right to enter. Respect private property.

## Run on 64-bit Windows

1. [Download DecayIndex UK for Windows x64](https://github.com/vibecodrr/DecayIndex/releases/latest/download/DecayIndex-UK-Windows-x64.zip) and extract the entire ZIP into a folder.
2. Double-click **DecayIndex.exe**. Keep its console open. Your default browser opens [the local app](http://127.0.0.1:48731). If it does not, open that address yourself. Use DecayIndex.cmd as an alternative launcher.
3. Search for a UK town, postcode or landmark, then select a matching place. Pick a square size or use **Draw area** and click opposite corners. Start with 250 m or 500 m.
4. Click **Scan selected area**. Open a result or map marker, then choose **Research** or **Save**. Saved entries live in this browser profile. Photos and edit lists are temporary.
5. Close the console or press Ctrl+C to stop. Internet access is required for live data. Only run one copy at once.

## Optional services

Click **API keys** to enter session keys. For persistent configuration copy .env.example to .env beside server.mjs, set the values you want and restart. Keep .env private. Never distribute a folder with keys in it.

| Service | What it adds |
| --- | --- |
| [Google AI Studio](https://aistudio.google.com/apikey) | Gemini 3.1 Flash-Lite analyses evidence and images. Change GEMINI_MODEL to choose another compatible model. |
| [Tavily](https://app.tavily.com/) | Searches for historical and current web records near the property. |
| [Mapillary](https://www.mapillary.com/developer) | A client access token enables a nearby street-level image where available. |

With Gemini enabled, choose 1, 3, 5 or 10 top candidates for automatic research. Each reviewed site can use one Gemini request and one Tavily search. Stop prevents further candidates, but a request already sent may finish and incur charges. Check current [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Tavily pricing](https://www.tavily.com/pricing) before enabling billing. Free allowances vary.

Keyless scans use map tags. Research also retrieves available map edits, satellite context and nearby Wikimedia Commons photographs. The Street View link opens Google Maps for manual inspection. Google Street View pixels are never extracted.

## Interpreting results

- Scans cover up to 4 km², under 4 km tall. The selection centre and returned building centres must fall within the bundled approximate UK coastline. Coastal and border locations can be missed.
- The app requests up to 5,001 map objects and shows the top 500. An explicit abandonment tag ranks above disuse, ruins or vacant shops. Active-use tags lower priority. Equal ranks retain provider order. Blue pins have an AI assessment, green pins indicate positive map signals and white pins are other mapped buildings.
- Large scans can time out. When Overpass is unavailable, areas up to 0.36 km² can fall back to OSM map data without multipolygon relations. If busy, wait before trying a smaller area. Do not automate bulk scans against public servers.
- The Esri aerial basemap is for display only. AI receives 2020 Sentinel-2 regional context, which is too coarse to assess individual roofs. For detail, open a report and attach an aerial or exterior image you are authorised to share, then run Research. Images are resized in the browser.
- Nearby street photos may face away from a building. Wikimedia photos can also be indoor views. Check the linked original, capture date and creator. Edit dates are mapping activity. Search results can be unrelated. AI verdicts are uncalibrated estimates and can be wrong. An unknown result or missing tag says nothing definite about vacancy.

## Privacy and attribution

The local server binds to 127.0.0.1. Map providers receive viewport requests, Nominatim receives search terms and reverse lookups, and data sources receive geographic queries. With optional keys, Tavily receives place details, Mapillary receives a search box and Gemini receives building details, available evidence, photos and any attachment. Review each service's terms and data retention before enabling it. Browser storage is local and unencrypted.

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL, Nominatim and Overpass. [Usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) and its imagery providers. [Sentinel-2 cloudless by EOX IT Services GmbH](https://s2maps.eu/) contains modified Copernicus Sentinel data 2020, [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). For non-commercial research.
- [Mapillary contributors](https://www.mapillary.com/) and Wikimedia Commons contributors. See individual linked file pages for attribution and licence details.
- Approximate UK polygon from [Natural Earth via geo-countries](https://github.com/datasets/geo-countries), public domain. [Leaflet](https://leafletjs.com/) 1.9.4 licence in vendor/LICENSE. Node.js runtime licence in NODE-LICENSE.txt.

## Develop from source

Use Node.js 24 and run these commands from the project root. No package installation is needed.

~~~sh
node --test test.mjs
node server.mjs --open
~~~

Run node smoke.mjs for an optional live London test without configured keys. To rebuild the portable ZIP on Windows, place the official x64 Node 24.14.0 node.exe beside build.cmd and run build.cmd. The launcher uses the Windows .NET Framework C# compiler. Keep NODE-LICENSE.txt in sync when changing runtime versions. The ZIP contains only listed runtime files and never .env.

## Licence

DecayIndex is available under the [MIT License](LICENSE). Third-party software, imagery and datasets retain their respective licences and usage restrictions.

# Worldwide Climb map

The public database in `public/atlas/` is © OpenStreetMap contributors and DecayIndex, available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). This licence covers the database. The project’s software licence remains unchanged.

## Sources and limitations

- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), including a UK Geofabrik extract and worldwide Overpass exports. The manifest lists dates and missing global tag extracts. Close views can supplement the saved records using a rounded map centre and a bounded live query. Public service availability varies.
- [Wikidata](https://www.wikidata.org/) under CC0. Records are based on class and coordinates, excluding known dissolution dates. Heights are approximate.
- [FAA Daily Digital Obstacle File](https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dailydof/) downloaded 23 December 2026. Only selected obstacle types are included. Heights above ground are converted from feet. Generic towers are distinguished from known communications masts. The FAA data primarily covers the US. This map is unsuitable for navigation.
- Not a complete inventory. Some coordinates represent a site centre, a group of structures or an older installation. Nearby records can be duplicates. Temporary cranes can move or be removed. Nothing implies public access, safety or permission. Observe from public places.

## Refreshing

Run `node community/build-atlas.mjs <input-directory>` from the project root. The builder reads the existing UK records and local exports. Use a clean output directory for a release. Publish the manifest and its referenced files together. Check with `node --test community/atlas.test.mjs`.

The input directory accepts `DOF.CSV` from the FAA daily CSV archive, `osm-<kind>.json` containing Overpass JSON with element centres and tags, and `typed-<class>.json` containing Wikidata SPARQL bindings for type, item, loc, height and name. The builder lists supported kinds and class identifiers. For large imports use regional extracts or your own server. Raw exports and contributor information are not deployed.

Each region file contains rows of latitude and longitude in hundred-thousandths of a degree, kind index, source identifier, height in metres (zero when unknown) and optional name. IDs use n/w/r for OSM nodes, ways and relations, Q for Wikidata and F for FAA. The overview stores five bytes per row in manifest order. Latitude and longitude are unsigned 16-bit little-endian fractions within the region followed by a one-byte kind index. The overview is approximate. Open a region for the detailed coordinates.

Height refreshes use metric-<class>.json SPARQL bindings with statement-normalized P2048 quantities restricted to metres (Q11573). Raw, unitless Wikidata heights are ignored. When several heights exist the maximum reported value is used. Some records lack heights. An optional seventh column holds FAA city, state, country, height above ground and top elevation in feet, or an OpenStreetMap material, design and start date string separated by pipes.

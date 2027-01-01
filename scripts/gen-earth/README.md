# World's satellite pictures

Cuts `public/data/earth/` from ESA WorldCover's Sentinel-2 composite of 2021 (10 m, CC BY 4.0, no key):
<https://registry.opendata.aws/esa-worldcover-vito-composites/>. Kept as it was run, working files in `/tmp` (about 12 GB).

1. List the composite's `S2RGBNIR` files of the 2021 version into `/tmp/keys.txt`.
2. `thumbs.py <n>`: the small overview of every 1 degree square into `/tmp/s2/`.
3. `world.py`: one seamless picture of the Earth in Web Mercator (`/tmp/world.npy`).
4. `world_tiles.py`: tiles for zoom 2 to 6, open sea left out. Antarctica is drawn from Natural Earth's outline (`/tmp/ant.json`): the composite has none.
5. `regions.py`: zoom 7 to 13 for the cities in its list. 6. `index.py`: `index.json`, which the map reads to know what exists.

Changed from the source: brightness curve, seam matching, scale. The credit line in the map says "Contains modified Copernicus Sentinel data (2021), ESA WorldCover".

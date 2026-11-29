// Step 2b. Find the town or city the video story is about and fetch a recent,
// cloud-free Sentinel-2 satellite image of it from the Microsoft Planetary
// Computer (free, no account). The image shows the area, not the event: it is
// labelled that way in the video. Skips quietly when no place can be found or
// no clear image exists; the video then uses the globe alone.
//
// Needs work/cities15000.txt and work/countryInfo.txt from GeoNames (the
// workflow downloads them). Writes work/sat.json and work/sat.png.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { loadPlaces, findPlace } from './places.mjs';

const PC = 'https://planetarycomputer.microsoft.com/api';
const W = 1080, H = 1240;          // video area the image fills
const KM_PER_PX = 0.011;           // ~11 m per pixel, close to Sentinel-2's 10 m
const PIN_Y = 560;                 // where the place sits vertically in that area
const LOOKBACK_DAYS = 60;

const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const ed = JSON.parse(fs.readFileSync('work/edition.json', 'utf8'));
const raw = JSON.parse(fs.readFileSync('work/stories.json', 'utf8'));
const pick = ed.pick;
const src = raw.stories[ed.stories.findIndex((s) => s.id === pick.storyId)];
const done = (msg) => { console.log(msg); fs.rmSync('work/sat.json', { force: true }); process.exit(0); };
if (!src) done('Satellite view: skipped (story not found).');

// ---------- 1. find the place ----------
if (!fs.existsSync('work/cities15000.txt')) done('Satellite view: skipped (place list not downloaded).');
const places = loadPlaces('work/cities15000.txt', 'work/countryInfo.txt');
const place = findPlace(src, places, cfg.feeds.map((f) => f.name));
if (!place) done('Satellite view: skipped (no town or city named clearly enough in the story).');
const countryName = ed.names[place.country] || places.iso[place.cc].name;
console.log(`Satellite view: place is ${place.name}, ${countryName} (${place.lat}, ${place.lon})`);

// ---------- 2. find a clear, recent image ----------
const kmLat = 111.32, kmLon = 111.32 * Math.cos(place.lat * Math.PI / 180);
const wKm = W * KM_PER_PX, hKm = H * KM_PER_PX;
const top = place.lat + (PIN_Y * KM_PER_PX) / kmLat;
const bbox = [place.lon - wKm / 2 / kmLon, top - hKm / kmLat, place.lon + wKm / 2 / kmLon, top];

async function json(url, body) {
  const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) } : { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.json();
}
const imageUrl = (id, w, h) => `${PC}/data/v1/item/bbox/${bbox.map((v) => v.toFixed(6)).join(',')}/${w}x${h}.png?` +
  new URLSearchParams([['collection', 'sentinel-2-l2a'], ['item', id], ['assets', 'visual'], ['asset_bidx', 'visual|1,2,3'], ['nodata', '0']]);
async function png(url, file) {
  const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!r.ok) throw new Error('image service answered ' + r.status);
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}
// Share of the picture that is empty (outside the scene) or cloud.
function inspect(file) {
  const px = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
  let empty = 0, cloud = 0, light = 0, n = px.length / 4;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2], a = px[i + 3];
    if (a === 0 || r + g + b === 0) { empty++; continue; }
    if (Math.min(r, g, b) > 175 && Math.max(r, g, b) - Math.min(r, g, b) < 30) cloud++;
    light += 0.3 * r + 0.59 * g + 0.11 * b;
  }
  return { empty: empty / n, cloud: cloud / n, light: light / Math.max(1, n - empty) };
}

const now = Date.now();
const search = await json(`${PC}/stac/v1/search`, {
  collections: ['sentinel-2-l2a'],
  intersects: { type: 'Point', coordinates: [place.lon, place.lat] },
  datetime: `${new Date(now - LOOKBACK_DAYS * 864e5).toISOString()}/${new Date(now).toISOString()}`,
  query: { 'eo:cloud_cover': { lt: 50 } },
  sortby: [{ field: 'properties.datetime', direction: 'desc' }],
  limit: 14
});
let chosen = null, fallback = null;
for (const item of search.features || []) {
  try {
    await png(imageUrl(item.id, W / 5, H / 5), 'work/sat-test.png');
    const q = inspect('work/sat-test.png');
    console.log(`  ${item.id.slice(0, 24)}  ${item.properties.datetime.slice(0, 10)}  empty ${(q.empty * 100).toFixed(0)}%  cloud ${(q.cloud * 100).toFixed(0)}%`);
    if (q.empty > 0.02) continue;
    if (q.cloud < 0.08) { chosen = { item, q }; break; }
    if (q.cloud < 0.25 && (!fallback || q.cloud < fallback.q.cloud)) fallback = { item, q };
  } catch (e) { console.log('  ' + item.id + ': ' + e.message); }
}
chosen = chosen || fallback;
if (!chosen) done('Satellite view: skipped (no clear image in the last ' + LOOKBACK_DAYS + ' days).');
// Winter and high-latitude scenes come out dark; brighten them for the video.
const gain = Math.min(1.9, Math.max(1, 105 / Math.max(1, chosen.q.light)));
chosen = chosen.item;

await png(imageUrl(chosen.id, W, H), 'work/sat.png');
const date = chosen.properties.datetime.slice(0, 10);
fs.writeFileSync('work/sat.json', JSON.stringify({
  place: place.name, country: countryName, lat: place.lat, lon: place.lon, date,
  item: chosen.id, platform: (chosen.properties.platform || 'Sentinel-2').replace(/^sentinel/i, 'Sentinel'),
  credit: `Contains modified Copernicus Sentinel data ${date.slice(0, 4)}`, gain: +gain.toFixed(2), file: 'work/sat.png'
}, null, 1));
console.log(`Satellite view: ${chosen.id} from ${date}, brightness x${gain.toFixed(2)}.`);

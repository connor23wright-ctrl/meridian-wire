// Map layers for the site's globe, refreshed by the daily run and every three
// hours by the "Map layers" workflow:
//   site/data/fires.json       NASA FIRMS fire detections from the last 24 hours
//   site/data/satellites.json  orbits of imaging satellites; the site works out
//                              where each one is at the moment you look
// The satellite list follows Cheyenne by Michael Cruickshank
// (github.com/MJCruickshank/cheyenne, MIT). If a source does not answer, the
// files already on the live site are kept, so a failure never empties a layer.
import fs from 'node:fs';

const FIRMS = 'https://firms.modaps.eosdis.nasa.gov/data/active_fire';
const FIRE_FILES = ['noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv', 'noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv'];
const CELL = 0.25;          // fires are grouped into cells of a quarter degree (~25 km)
const MAX_CELLS = 25000;
const CELESTRAK = 'https://celestrak.org/NORAD/elements/gp.php?GROUP=active&FORMAT=tle';
const FLEETS = [
  { id: 'sentinel-2', name: 'Sentinel-2', kind: 'Optical, 10 m', operator: 'ESA / Copernicus', color: '#ffc247', match: [/^SENTINEL-2[A-D]$/] },
  { id: 'sentinel-1', name: 'Sentinel-1', kind: 'Radar, 10 m', operator: 'ESA / Copernicus', color: '#ff5fa8', match: [/^SENTINEL-1[A-D]$/] },
  { id: 'landsat', name: 'Landsat 8/9', kind: 'Optical and thermal, 30 m', operator: 'USGS / NASA', color: '#6fb6ff', match: [/^LANDSAT [89]$/] },
  { id: 'viirs', name: 'VIIRS', kind: 'Daily global, detects the fires on this map', operator: 'NOAA / NASA', color: '#c9a0ff', match: [/^SUOMI NPP$/, /^NOAA 2[01]( |$)/] },
  { id: 'vantor', name: 'WorldView / Legion', kind: 'Very high resolution, 0.3-0.5 m', operator: 'Vantor (formerly Maxar)', color: '#f4f1de', match: [/^WORLDVIEW-\d/, /^GEOEYE 1$/, /^LEGION \d/] }
];

const repo = process.env.GITHUB_REPOSITORY || '';
const siteUrl = process.env.SITE_URL || (repo ? `https://${repo.split('/')[0].toLowerCase()}.github.io/${repo.split('/')[1]}/` : '');
const get = async (url, ms = 120000) => {
  const r = await fetch(url, { headers: { 'user-agent': 'MeridianWire/1.0 (+github.com/' + (repo || 'meridian-wire') + ')' }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.text();
};
fs.mkdirSync('site/data', { recursive: true });

async function keepLive(file, why) {
  console.log(`${file}: ${why}. Keeping the copy on the live site.`);
  try { fs.writeFileSync('site/data/' + file, await get(siteUrl + 'data/' + file, 60000)); }
  catch (e) { console.log(`${file}: no live copy either (${e.message}); the layer will be hidden.`); }
}

// ---------- fires ----------
export function groupFires(csvs) {
  const cells = new Map();
  let rows = 0, latest = '';
  for (const csv of csvs) {
    const lines = csv.trim().split('\n');
    const head = lines.shift().split(',');
    const col = (n) => head.indexOf(n);
    const [iLat, iLon, iConf, iFrp, iDate, iTime] = ['latitude', 'longitude', 'confidence', 'frp', 'acq_date', 'acq_time'].map(col);
    for (const line of lines) {
      const c = line.split(',');
      const conf = (c[iConf] || '').toLowerCase();
      if (conf === 'l' || conf === 'low') continue;            // low-confidence detections are often not fires
      const lat = +c[iLat], lon = +c[iLon];
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      rows++;
      const when = `${c[iDate]} ${(c[iTime] || '').padStart(4, '0')}`;
      if (when > latest) latest = when;
      const key = Math.round(lat / CELL) + ':' + Math.round(lon / CELL);
      const cell = cells.get(key) || { lat: 0, lon: 0, n: 0, frp: 0 };
      cell.lat += lat; cell.lon += lon; cell.n++; cell.frp += +c[iFrp] || 0;
      cells.set(key, cell);
    }
  }
  const out = [...cells.values()].sort((a, b) => b.frp - a.frp).slice(0, MAX_CELLS)
    .map((c) => [+(c.lat / c.n).toFixed(3), +(c.lon / c.n).toFixed(3), c.n, Math.round(c.frp)]);
  return { rows, latest, cells: out };
}

try {
  const csvs = await Promise.all(FIRE_FILES.map((f) => get(`${FIRMS}/${f}`)));
  if (!csvs.every((t) => t.startsWith('latitude'))) throw new Error('unexpected reply from FIRMS');
  const g = groupFires(csvs);
  if (g.rows < 1000) throw new Error(`only ${g.rows} detections`);
  const latest = g.latest ? `${g.latest.slice(0, 10)}T${g.latest.slice(11, 13)}:${g.latest.slice(13, 15)}:00Z` : null;
  fs.writeFileSync('site/data/fires.json', JSON.stringify({
    generated: new Date().toISOString(), latest, window: '24h', cellDeg: CELL,
    source: 'NASA FIRMS, VIIRS on NOAA-20 and NOAA-21', detections: g.rows,
    fields: ['lat', 'lon', 'detections', 'fire power MW'], cells: g.cells
  }));
  console.log(`fires.json: ${g.rows} detections in ${g.cells.length} cells, newest ${latest}.`);
} catch (e) { await keepLive('fires.json', 'FIRMS failed: ' + e.message); }

// ---------- satellites ----------
try {
  const lines = (await get(CELESTRAK)).split(/\r?\n/);
  const sats = [];
  for (let i = 0; i + 2 < lines.length; i++) {
    if (!lines[i + 1].startsWith('1 ') || !lines[i + 2].startsWith('2 ')) continue;
    const name = lines[i].trim();
    const fleet = FLEETS.find((f) => f.match.some((re) => re.test(name)));
    if (fleet) sats.push({ name, fleet: fleet.id, l1: lines[i + 1].trim(), l2: lines[i + 2].trim() });
    i += 2;
  }
  if (sats.length < 8) throw new Error(`only ${sats.length} satellites matched`);
  fs.writeFileSync('site/data/satellites.json', JSON.stringify({
    generated: new Date().toISOString(), source: 'CelesTrak',
    fleets: FLEETS.map(({ match, ...f }) => f), sats
  }, null, 1));
  console.log(`satellites.json: ${sats.length} satellites (${FLEETS.map((f) => `${f.name} ${sats.filter((s) => s.fleet === f.id).length}`).join(', ')}).`);
} catch (e) { await keepLive('satellites.json', 'CelesTrak failed: ' + e.message); }

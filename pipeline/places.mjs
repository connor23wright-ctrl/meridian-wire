// Finds the town or city a story is about, using the GeoNames list of places
// with 15,000 or more people. Only places in the story's own countries count.
import fs from 'node:fs';

export function loadPlaces(citiesPath, countryPath) {
  const iso = {};
  for (const line of fs.readFileSync(countryPath, 'utf8').split('\n')) {
    if (!line || line[0] === '#') continue;
    const c = line.split('\t');
    if (c[2] && c[0]) iso[c[0]] = { num: c[2].padStart(3, '0'), name: c[4] };
  }
  const byName = new Map();
  const ok = (n) => n.length >= 4 && /^[A-Z][A-Za-z' .-]+$/.test(n) && n.split(' ').length <= 3;
  for (const line of fs.readFileSync(citiesPath, 'utf8').split('\n')) {
    const c = line.split('\t');
    if (c.length < 15 || !iso[c[8]]) continue;
    const place = { name: c[2] || c[1], lat: +c[4], lon: +c[5], cc: c[8], country: iso[c[8]].num, pop: +c[14] || 0 };
    const names = new Set([c[1], c[2], ...(c[3] ? c[3].split(',') : [])].filter(ok));
    for (const n of names) {
      if (!byName.has(n)) byName.set(n, []);
      byName.get(n).push(place);
    }
  }
  return { byName, iso };
}

export function findPlace(story, places, outlets) {
  const allowed = new Set(story.countries);
  const strip = (s) => outlets.reduce((t, o) => t.split(o).join(' '), s);
  const parts = story.snippets.flatMap((s) => [{ text: strip(s.title), w: 2 }, { text: strip(s.text || ''), w: 1 }]);
  const score = new Map();
  for (const { text, w } of parts) {
    // Candidate names: runs of capitalised words, e.g. "Khan Younis", "Port Sudan".
    for (const m of text.matchAll(/\b[A-Z][a-z'’-]+(?:[ -][A-Z][a-z'’-]+){0,2}\b/g)) {
      const words = m[0].replace(/’/g, "'").split(/[ -]/);
      // Try the longest name first: "Port Sudan" before "Sudan".
      for (let n = words.length; n >= 1; n--) {
        let found = false;
        for (let i = 0; i + n <= words.length; i++) {
          const name = words.slice(i, i + n).join(' ');
          const hits = (places.byName.get(name) || places.byName.get(name.replace(/ /g, '-')) || []).filter((p) => allowed.has(p.country));
          if (!hits.length) continue;
          const best = hits.sort((a, b) => b.pop - a.pop)[0];
          const key = best.name + '|' + best.cc;
          const s = score.get(key) || { place: best, score: 0 };
          s.score += w; score.set(key, s); found = true;
        }
        if (found) break;
      }
    }
  }
  // On a tie prefer the smaller place: "Gaza" also names the whole strip, "Khan Younis" only the town.
  const ranked = [...score.values()].sort((a, b) => b.score - a.score || a.place.pop - b.place.pop);
  return ranked.length && ranked[0].score >= 2 ? ranked[0].place : null;
}


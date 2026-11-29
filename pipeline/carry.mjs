// Used by the "Map layers" workflow. The site's videos are not stored in the
// repository, so before the site is published again they are copied from the
// live site. If any of them cannot be copied, this stops the run, so a
// layer refresh can never publish a site with its videos missing.
import fs from 'node:fs';

const repo = process.env.GITHUB_REPOSITORY || '';
const siteUrl = process.env.SITE_URL || `https://${repo.split('/')[0].toLowerCase()}.github.io/${repo.split('/')[1]}/`;
const latest = JSON.parse(fs.readFileSync('site/data/latest.json', 'utf8'));
fs.mkdirSync('site/videos', { recursive: true });
for (const v of latest.videos || []) {
  if (!/^videos\/[\w.-]+\.mp4$/.test(v.file)) continue;
  const r = await fetch(siteUrl + v.file, { signal: AbortSignal.timeout(180000) });
  if (!r.ok) { console.error(`Could not copy ${v.file} from the live site (${r.status}). Not publishing.`); process.exit(1); }
  fs.writeFileSync('site/' + v.file, Buffer.from(await r.arrayBuffer()));
  console.log('Copied ' + v.file);
}

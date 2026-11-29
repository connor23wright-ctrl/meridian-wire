# Meridian Wire

A world-news globe that updates itself once a day and makes one short vertical video about the day's top story.

- **Site:** https://connor23wright-ctrl.github.io/meridian-wire/
- **Runs:** every day at 13:17 UTC (about 5:17 am Pacific), or any time from the Actions tab.

## What happens each day

1. **Gather.** Headlines are pulled from the outlets listed in `config.json`. Headlines about the same event are grouped, and events are ranked by how many different outlets carry them.
2. **Write.** Each story gets a short neutral summary, and the top story that can be placed on the map gets a headline and a 25-second narration. Every story keeps links to the outlets that reported it.
3. **Voice.** The narration is read by a synthetic voice. If the online voice doesn't answer, a built-in one is used.
4. **Render.** The video (1080 x 1920, vertical) is drawn frame by frame: the globe turns to the countries involved and lights them up. When the story names a town or city clearly, the video then cuts to a recent cloud-free Sentinel-2 satellite image of it, labelled as a view of the area, not of the event.
5. **Publish.** The site gets the new stories and the new video. The last 7 videos stay on the site.
6. **Map layers.** The globe on the site can show imaging satellites where they are right now, and NASA's fire detections from the last 24 hours. These are refreshed every three hours by the **Map layers** workflow.
7. **Post.** If posting is set up, the video goes to your TikTok, YouTube, Instagram and X accounts through Postiz.

## One-time setup (all in the browser)

**Turn on the site**

1. In this repository open **Settings**, then **Pages**.
2. Under "Build and deployment", set **Source** to **GitHub Actions**.

**Run it the first time**

1. Open the **Actions** tab. If asked, click the button to enable workflows.
2. Click **Daily edition** on the left, then **Run workflow**, then the green **Run workflow** button.
3. It takes roughly 10 to 15 minutes. A green tick means the site is updated.

**Turn on posting**

1. Create a Postiz account and connect your TikTok, YouTube, Instagram and X accounts inside it.
2. Copy your Postiz API key from its settings.
3. In this repository open **Settings**, then **Secrets and variables**, then **Actions**, then **New repository secret**. Name it `POSTIZ_API_KEY` and paste the key.

Until that secret exists, the daily run skips posting and everything else still works.

**Better scripts (optional)**

Without this, the site and the video use each outlet's own headline and first sentence. To have Claude write short neutral summaries and a proper 25-second script instead, create an API key at console.anthropic.com (this is billed by use, a few cents a day at most), then add it here as a repository secret named `ANTHROPIC_API_KEY`, the same way as the Postiz key.

## Approving posts

`config.json` starts with `"postMode": "draft"`. Each day's posts are saved in Postiz as drafts and you publish them there. When you trust the output, open `config.json` here on GitHub, click the pencil, change `"draft"` to `"now"`, and commit. Posts then publish without you.

## Things you can change in `config.json`

| Setting | What it does |
| --- | --- |
| `brand` | The name shown on the video. |
| `videoLabel` | The orange tag on the video, for example `TOP STORY`. |
| `postMode` | `draft` (you approve) or `now` (automatic). |
| `markAsAiGenerated` | Sets TikTok's AI-generated label on each post. |
| `voice` | The online narration voice. |
| `backupVoice` | The built-in voice used when the online one doesn't answer. |
| `model` | The Claude model that writes the script when an API key is set. |
| `feeds` | The news outlets that are read. Add or remove lines. |

## Testing without publishing

On the **Actions** tab, **Daily edition**, **Run workflow**, tick **Test run**. It makes the video but does not change the site or post anything. The video can be downloaded from the run's page under "Artifacts".

## The full satellite board (Cheyenne)

The satellite layers and the satellite shot are based on [Cheyenne](https://github.com/MJCruickshank/cheyenne) by Michael Cruickshank, an earth-observation board for open-source investigators. The full board does much more (imagery search, time-lapses, ship detection, burn scars) but needs a small program running on your own computer, so it is not part of this site. To run it on Windows:

1. Install Python from [python.org/downloads](https://www.python.org/downloads/). In the installer, tick **Add python.exe to PATH**.
2. Open [github.com/MJCruickshank/cheyenne](https://github.com/MJCruickshank/cheyenne), click the green **Code** button, then **Download ZIP**. Right-click the downloaded file and choose **Extract All**.
3. In the extracted folder, double-click **server.py**. If Windows asks how to open it, choose **Python**. A black window opens; leave it open while you use the board.
4. In your browser go to **http://localhost:8642**. Close the black window to stop it.

It is meant for your own use on your own computer. Its author warns against putting it on the internet, because it has no passwords.

## Credits

- Satellite images: contains modified Copernicus Sentinel data, served by the Microsoft Planetary Computer.
- Fire detections: NASA FIRMS (VIIRS on NOAA-20 and NOAA-21).
- Satellite orbits: CelesTrak. Positions are worked out in the browser with [satellite.js](https://github.com/shashwatak/satellite-js) (MIT).
- Place names: [GeoNames](https://www.geonames.org) (CC BY 4.0).
- Satellite fleets and data sources follow [Cheyenne](https://github.com/MJCruickshank/cheyenne) by Michael Cruickshank (MIT).

## If a run fails

Open the **Actions** tab, click the failed run, and click the red step to see its message. Step 1 lists which news feeds answered. A feed that fails is skipped; the run only stops if fewer than three answer.

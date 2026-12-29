# Reproduce the result

The reference MP4 in [web/tour.mp4](../web/tour.mp4) has 1,800 frames at 60 fps. Only frames 0–1619 are the 3D scene. Its [SHA-256 and timing](../film/reference.json) identify the exact export. No recording is needed for the live renderer.

## Inspect the shipped evidence

[Open the frame viewer](https://threert.github.io/CoveRT/report.html?frame=1084). Choose a counter, drag the cursor, or use the arrow keys. The two curves show independent runs. The movie shows the native run. **Open live view** takes you to the matching camera and water time in the browser. During the final three seconds the graphics are a title card and have no geometry samples.

Run `npm run check:film` with Node.js 24 before installing anything. It checks the recording digest, shot times, water times, instance arithmetic, cluster capacities and main-view totals. It also finds each peak directly in the CSV. This is a consistency check. To measure the GPU independently, use the steps below.

- [Native film readbacks](../web/data/film-native.csv) and [browser readbacks](../web/data/film-web.csv) use the same frame schedule and 1920 × 1080 output.
- Each CSV row stores frame index, film time, camera time, sea time, selected triangles on the hero rock, boat and coast, selected clusters, capacity, ordinary triangles and main-view triangles. The hero rock is already included in the coast.
- [Source counts](../web/assets/coast.json) sum each part's instance count times the number of triangles in its source scan. The boat is separate. Each selected cluster has up to 64 triangle slots. [meter.ts](../src/meter.ts) reads the queue and looks up the used length per cluster, excluding empty slots. Each run rejects clipped or missing readbacks. This uses Three r188 internals and must be rechecked before an engine upgrade.
- [Ordinary geometry](../web/data/meshes.json) contributes 384,868 triangles. The formula is `main = shore + hull + regular`. At frame 1,084 the recorded result is 2,061,061 + 0 + 384,868 = 2,445,929. It excludes separate reflection, shadow, depth and ray tracing work. These figures do not count visible pixels or all renderer passes.
- The separate 37-second extended tour has [web](../web/data/web.csv) and [native](../web/data/native.csv) traces sampled at 30 Hz. Its cuts, warm-up history and peaks differ from the shorter film.

## Render a fresh trace

```sh
npm run setup
npm run typecheck
npm test
npm run check:package
npm start
```

Open another terminal at the project root. The browser checks use an installed Chromium browser with WebGPU. Set `BROWSER_BIN` to the executable if needed. The default URL is http://127.0.0.1:4287. Use `COVE_URL` to check a different server.

```sh
npm run check:browser
npm run profile:film
npm run check:film -- out/film-web/film-web.csv
```

The browser run performs a real indirect meshlet draw and reads back a test pixel. It then waits for a fresh queue sample after every scene frame and rejects requests for any MP4 or CSV. [Shot selection](../film/plan.mjs) includes warm-up frames and the second boat pass. The raw queue samples remain in the output directory. Use `npm run live:web` for real-time frame timing instead.

For native reproduction install ThreeRT's desktop prerequisites, including Rust. Capture writes several GB of PNGs. Use a fresh directory via `RESULTS` for each run.

```sh
npm run native:check -- --high --query="frame=1084&stats"
npm run record:film
npm run check:film -- out/film-native/film-native.csv
```

The capture defaults to hardware ray queries and verifies the active renderer. Pass `-- --allow-raster` to record a separately identified raster run. The script does not read the reference movie or recorded counts. The final composition uses the fresh PNGs and fresh measured peak. Lighting and the exact queue contents can vary with residency, driver, resolution and GPU. Seeking to an isolated pose skips prior occlusion history. Compare the distributions and individual poses. Fresh frame hashes may differ.

## Rebuild the 30-second film

After the native capture, run `npm run assemble:film` with the same `RESULTS` directory. This optional step requires Bash, Swift with AppKit, ffmpeg with libx264 and ffprobe. It writes `out/film-native/CoveRT-replay.mp4` by default.

[The compositor](../film/Titles.swift) reads the capture's own PNGs and measured counts for the first 1,620 frames. [The assembly script](../film/assemble.sh) copies the last 180 frames of the rotating ThreeRT mark and the edited stereo track from the included reference MP4. It checks the length, frame count, decoded outro and audio before replacing the replay. The reference film stays unchanged. The scene itself runs without the reference media.

A replay on the same machine reproduced the reference's main-view triangle counts for all 1,620 frames. Shading and some cluster colors differed. Timing-dependent resource placement can affect the colors in the diagnostic view. Use the per-frame counts and camera coordinates to compare geometry.

## Rebuild assets

The baked runtime files are in Git. To reproduce them from their source scans, use a separate checkout and run `npm run fetch`, `npm run fetch -- --check`, `npm run bake` and `npm run build`. [The source lock](../tools/sources.lock.json) pins the URLs, lengths and SHA-256 checksums. Check [the licenses](../web/assets/CREDITS.txt) before redistribution. Re-record traces if geometry changes.

## Delivery

`npm run build` generates the static site in `out/site`. `npm run package` generates the ThreeRT library format in `out/package` using [threert.json](../threert.json). It omits the recorded movie and measurement files. `npm run check:package` verifies the package digests and runs the entry with the pinned player renderer in a browser harness. It checks that the package uses the player's own renderer and responds to the ray tracing switch. This tests the switch wiring. Hardware ray queries require a native run.

In a ThreeRT player, open the project and press **I** to show the counters. On hardware with ray queries, toggle ray tracing off and back on. The lighting label should follow the switch. Select the rock view and check that clusters are still drawn in both modes.

`npm run build:site` generates both outputs, with the player package under `out/site/package/v<build>/`. Publish `out/site` as the site root over HTTPS. For a fork, set the package URL in the manifest to the corresponding folder and update the project links. Increase the build number and change the package URL together when you change the package contents.

To test the deployed application against the source tree, set `COVE_URL` to your site without a trailing slash. The report check tests seeking, both traces, the card at the end, and the round trip to the live camera.

```sh
export COVE_URL=https://threert.github.io/CoveRT
npm run check:report
npm run check:browser
```

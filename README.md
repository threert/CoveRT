# CoveRT

A virtual geometry study built with Three.js r188 and ThreeRT. Fly through a rocky inlet, drag a split across the boat and inspect the GPU-selected clusters on one rock.

[Play in WebGPU](https://threert.github.io/CoveRT/) · [Explore the measured frames](https://threert.github.io/CoveRT/report.html?frame=1084) · [ThreeRT manifest](threert.json)

![CoveRT fishing boat in the inlet](docs/cover.jpg)

[Watch the 30-second reference film](https://raw.githubusercontent.com/threert/CoveRT/main/web/tour.mp4) · [Verify the counts](docs/validation.md) · [Scene provenance](docs/audit.md) · [Asset credits](web/assets/CREDITS.txt)

## Open in ThreeRT

Choose **Open in ThreeRT** on the [demo page](https://threert.github.io/CoveRT/) or paste `https://github.com/threert/CoveRT` into **Add from GitHub** in the player. The [manifest](threert.json) points to a 172 MiB download with the compiled scene, meshes, textures and sound. The film and measurement files stay on the website.

## Build from source

Use Node.js 24 or newer and Git. The baked meshes and textures are included. The setup script initializes the [pinned ThreeRT submodule](https://github.com/meshy-dev/ThreeRT/tree/9cc2e1e557f11083d059034d7d68761e91767712) and installs its locked dependencies.

```sh
git clone https://github.com/threert/CoveRT.git
cd CoveRT
npm run setup
npm run check:film
npm start
```

Open [the tour](http://127.0.0.1:4287/), [the boat in split view](http://127.0.0.1:4287/?t=10&mode=split), [one rock](http://127.0.0.1:4287/?frame=832&stats) or [the film's peak camera](http://127.0.0.1:4287/?frame=1084&stats). A WebGPU adapter is required for live rendering. The recording is an explicit fallback. The live scene never samples it or the CSV files.

For a native window, install the [ThreeRT build prerequisites](https://github.com/meshy-dev/ThreeRT/blob/9cc2e1e557f11083d059034d7d68761e91767712/README.md) and run `npm run play`. The [manifest](threert.json) points the web build, the desktop build and the client package to the same scene.

## What to check

Four scanned rock meshes are placed 9,301 times, giving **3,675,958,927 source triangles** when expanded by instance. The four shared meshes contain 2,877,785 triangles in total. The boat adds 37,461 source triangles. The shaded view and cluster overlay use the same geometry. The colors come from the actual selected triangles and instances.

| Main camera view at 1920 × 1080 | Peak triangles | Frame in the film |
| --- | ---: | ---: |
| [Native ThreeRT HybridRenderer](web/data/film-native.csv) | 2,445,929 | 1,084 |
| [Browser WebGPU](web/data/film-web.csv) | 2,451,865 | 1,116 |

Each run covers all 1,620 rendered frames in the 27-second camera edit. The final 180 frames are the ThreeRT outro. These are **geometry counts**, recorded with a readback barrier. The 60 fps movie is an offline capture. Live performance depends on the GPU, resolution and streaming history. Counts include the shore, boat, water, sky, spray and birds. Additional passes such as shadows, reflections and depth are excluded.

The native renderer can use hardware ray queries. The browser uses raster shading with the same [meshlet pipeline](https://github.com/meshy-dev/ThreeRT/blob/9cc2e1e557f11083d059034d7d68761e91767712/packages/three/src/virtual/pipeline.ts). Expect differences in lighting, shadows, reflections and cluster residency. [Re-run both captures](docs/validation.md) to compare your own hardware.

## Explore

The interactive 37-second tour gives you time to look around. The separate [edit schedule](src/cut.ts) reproduces the shorter film, including its independent water clock and the continuous camera through the color wipe.

| Input | Action |
| --- | --- |
| Drag, scroll, pinch | Look around and move |
| WASD, Q / E, Shift, F | Fly, change height, move faster, return to the tour |
| Space, R, 1–8 | Pause, restart, jump to a shot |
| C, I | Cycle views and open the live GPU counters |
| M, H, ? | Surf, hide controls, help |

Use `?frame=0` through `?frame=1619` to inspect a film pose, `?t=5.7` to pause the extended tour, `&stats` to open counts and `&probe` for the ThreeRT indirect draw and pixel test. `mode` accepts `tour`, `surface`, `clusters`, `split` and `rock`. Drag the split to reveal the surface. Press F to give the camera back.

## Source map

- [Renderer and frame loop](src/main.ts), [coast](src/rocks.ts), [virtual assets](src/resources.ts), [cluster coloring](src/light.ts).
- [GPU readback](src/meter.ts), [ordinary geometry](src/inventory.ts), [camera](src/tour.ts), [controls](src/pilot.ts).
- [Water](src/sea.ts), [wave spectrum](src/swell.ts), [boat](src/boat.ts), [spray](src/spray.ts) and [gulls](src/gulls.ts).
- [Film capture](film/capture.mjs), [browser replay](film/profile.mjs), [offline titles](film/Titles.swift), [verification](film/verify.mjs) and [film assembly](film/assemble.sh).

## Origin and licenses

CoveRT is an independent reconstruction inspired by [George Kal's RaySynapse demo](https://x.com/georgevibing/status/2137553829398806776). We matched its published rock instance and source triangle totals. The layout, assets, camera track and shading are our own reconstruction. The two films do not measure identical workloads. See [what the public sources establish](docs/audit.md).

Project code is under the [MIT license](LICENSE). [ThreeRT and Three.js notices](web/assets/SOFTWARE.txt) apply to those libraries. The adapted boat scan by Moshe Caine is [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Rock scans and skies are from [Poly Haven](https://polyhaven.com/license), CC0. Retain the [credits, links and modification notes](web/assets/CREDITS.txt). The project code license does not relicense the reference film, audio, branding or third-party media.

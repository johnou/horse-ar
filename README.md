# Equus AR

[View the horse on GitHub Pages](https://johnou.github.io/horse-ar/)

Animated dapple-grey Arabian horse with markerless floor placement. The horse starts at real scale (2.08 m from hoof to ear). The five motions loop in place. Only the horse and its materials travel to the AR viewer.

## Run

Use Node.js 22 and npm. The models are already built. Install all dependencies so the startup script can prepare the Android variants.

```sh
npm ci
npm start
```

With the viewer running at http://127.0.0.1:4178 run the following in a second terminal with cloudflared installed.

```sh
npm run tunnel
```

Open the printed HTTPS URL on your phone. The temporary public link needs both processes and an awake, connected computer. It can take several minutes for Cloudflare to publish the DNS record. On desktop, **View in your space** shows a QR code with the selected motion.

## Place the horse

1. Open in Safari on iPhone or Chrome on an AR-compatible Android phone.
2. Choose Idle, Walk, Canter, Run or Jump, then tap **Quick Look** on iPhone or **View in your space** on Android.
3. Allow camera access. Aim at a well-lit, level surface with visible texture. Move the phone slowly to let it detect the floor. Leave room for the whole horse.
4. Drag to move and pinch to resize. In Quick Look, choose **AR** if the object tab is open.

## Circle Me

- **iPhone and iPad** — In Safari tap **Circle Me** beside Quick Look on the preview page, or [open Circle Me directly](https://johnou.github.io/horse-ar/circle.html). Tap **Start camera**, allow motion and camera access and scan a well-lit, textured floor. The horse starts running once tracking settles. Tap **Bring in front** to move the horse back into view. Close with the × button to return to the preview.
- **Android WebXR** — In Chrome place the horse on a level floor and tap **Circle Me · 4 m**. Tap **Stop circle** to restore the previous motion and placement, or select a motion to play it at the original spot.

The horse starts ahead of you and runs clockwise. Each lap takes about 5.6 seconds. Turn the phone to follow it. The dot shows the horse’s bearing, and arrows help you find it offscreen. The centre follows the phone’s horizontal position, even while paused. The radius is 4 m in tracked space. Physical accuracy depends on the camera’s floor and scale estimates. Use a flat, open area. The path does not detect obstacles.

Safari loads the [8th Wall world tracker](https://8thwall.org/docs/engine/overview) on the separate camera page. It uses absolute scale and estimates a horizontal floor. The self-hosted distribution includes the original XR Engine © 2026 Niantic Spatial, Inc. under its [license and warranty disclaimer](https://github.com/8thwall/engine/blob/main/LICENSE). [Quick Look and Scene Viewer run outside the page](https://modelviewer.dev/examples/augmentedreality/) and keep their existing animation options. The WebXR integration uses the scene supplied by model-viewer 4.4.0. Run the XR tests before upgrading it.

## Change motion in AR

- **Android WebXR** — Tap Idle, Walk, Canter, Run or Jump in the bottom bar. The horse stays placed. Tap pause to freeze the pose, then play to resume. Choosing another motion resumes playback.
- **Apple Quick Look** — Open the configuration menu and choose **Animation**. Each USDZ contains all five loops and opens on the motion chosen in the preview. [Apple documents how Quick Look exposes variants](https://developer.apple.com/documentation/usd/creating-usd-files-for-apple-devices#Expose-configurations-as-variants).
- **Google Scene Viewer or older viewers without motion controls** — Close AR, choose a motion in the preview and open AR again. [Scene Viewer plays the first animation](https://developers.google.com/ar/develop/scene-viewer), so each Android fallback file contains a single clip.

Unsupported devices retain the interactive 3D preview. The server serves static files and generates QR codes. It receives no camera frames.

## GitHub Pages

Run `npm run pages` to build a standalone static site in `dist/`. The `gh-pages` branch contains this directory at its root. The build includes the viewer, fonts, per-motion QR codes, single-clip Android models and iPhone USDZ files. No running tunnel or Node server is needed on Pages. For a different deployment address, pass the full site URL with its trailing slash to the build command so the QR codes point to the right location.

## Verify

```sh
npm test
# Run these with the server running and Google Chrome installed
npm run browser
npm run xr
npm run safari
# With Playwright WebKit installed
TEST_WEBKIT=1 npm run safari
npm run delivery
# macOS with Apple USD tools
for clip in public/models/*.usdz; do usdchecker --arkit "$clip"; done
```

The browser, XR, Safari and delivery checks accept a URL as the last argument, e.g. `npm run browser -- https://your-host.trycloudflare.com`. XR tests use a synthetic wall and floor. Safari tests check the tracker download, use a simulated camera in Chrome and feed repeatable poses into the renderer in both browsers. The Quick Look exporter verifies every animation binding and loop in each package. Confirm camera tracking and Quick Look's configuration menu on a physical phone.

## Rebuild models

[Grab3D Arabian Horse](https://grab3d.com/models/animals/arabian-horse/) is [CC0](https://creativecommons.org/publicdomain/zero/1.0/). Grab3D describes the original mesh and textures as AI-assisted and refined in Blender. The mobile adaptation preserves three 2048 × 2048 textures and 53 bones, simplifies the mesh to 73,498 triangles, replaces the idle and walk cycles and adjusts timing, jump pose and ground contact. See [licenses](public/licenses.txt).

To regenerate with Blender 5.2 and Node, run from this directory.

```sh
mkdir -p .work
curl -fL https://grab3d.com/dl/arabian-horse-rigged/arabian-horse-rigged.glb -o .work/source.glb
node scripts/prepare.mjs
blender -b --factory-startup --python-exit-code 1 --python scripts/quicklook.py
npm test
```

The server exposes only the intended site, local viewer dependencies and Android models. Source assets and tunnel logs stay in the ignored .work directory.

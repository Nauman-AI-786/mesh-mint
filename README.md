# MeshMint — browser GLB compressor

A static, browser-only GLB optimizer. No backend, API, analytics, file upload, login, or server-side processing.

## Files

- `index.html` — application markup and pinned CDN import map
- `styles.css` — responsive dark interface
- `app.js` — Three.js previews, animation controls, file handling and download
- `compressor.js` — glTF-Transform WebIO pipeline and browser texture conversion

## Run locally

Serve the folder over HTTP (ES modules and import maps do not run reliably from `file://`):

```bash
python -m http.server 8080
```

Open `http://localhost:8080`.

## Deploy to Cloudflare Pages

1. Create a Git repository and add these four files at the repository root.
2. Push the repository to GitHub or GitLab.
3. In Cloudflare Dashboard, open **Workers & Pages → Create → Pages → Connect to Git**.
4. Select the repository.
5. Set **Framework preset: None**.
6. Set **Build command** to empty and **Build output directory** to `.`.
7. Deploy. No environment variables or server functions are required.

Alternatively, use **Direct Upload** and upload the folder contents as a static site.

## Pinned libraries

- Three.js `0.188.0`
- `@gltf-transform/core` `4.5.1`
- `@gltf-transform/extensions` `4.5.1`
- `@gltf-transform/functions` `4.5.1`
- `meshoptimizer` `1.3.0`

The browser loads these packages from jsDelivr and esm.sh. The first use requires an internet connection to retrieve the modules. GLB file bytes are not sent to either CDN or any application server.

## Compression behavior and limitations

- Meshopt uses glTF-Transform's `meshopt()` transform. It compresses supported geometry, morph target and animation streams. The GLB can require a Meshopt-capable runtime to load.
- The preview explicitly configures Three.js `GLTFLoader` with `MeshoptDecoder`.
- Texture resizing and WebP conversion happen locally through `createImageBitmap`, Canvas and `toBlob`. WebP output uses `EXT_texture_webp`, marked required. Target runtimes must support this extension.
- `prune()` and `dedup()` remove unused/repeated resources. No mesh simplification or lossy vertex reduction is performed, to avoid changing rigged character geometry.
- The app compares the written output to the input. If it is not smaller, the downloadable result is the original input.
- Cancel is cooperative: it aborts between processing stages. A browser API call already in progress (for example, image encoding or a transform) cannot be forcibly interrupted.
- The UI displays triangle counts and texture counts before/after. It does not claim that meshopt changes triangle counts.
- Some vendor extensions, encrypted files, unusual image formats, extremely large models, or memory-heavy files may fail. The app reports errors rather than silently replacing the source.

## Test checklist

- [ ] Load a valid static `.glb`; confirm the original preview renders.
- [ ] Drag to rotate and scroll/pinch to zoom; press Reset view.
- [ ] Load an animated, skinned character GLB; play each animation in both previews.
- [ ] Run each preset and verify progress reaches 100%.
- [ ] Toggle each advanced option and verify it changes the pipeline.
- [ ] Confirm output opens in the after preview.
- [ ] Download the result and reopen it in a separate GLB viewer or target game engine.
- [ ] Confirm output larger than input retains/downloads the original.
- [ ] Cancel a large model operation and confirm the original remains available.
- [ ] Test on Android Chrome with a small model and a representative production asset.
- [ ] Test WebP output in every target runtime; `EXT_texture_webp` support is required.

## Validation status

This source package was generated here, but it has **not** been executed in a real browser in this environment. CDN module resolution, WebIO extension round-tripping, WebP conversion, WebGL rendering, animation fidelity, Android memory behavior and Cloudflare deployment must be verified using the checklist above before calling the site production-ready.

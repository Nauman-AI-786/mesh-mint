import { WebIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTTextureWebP } from "@gltf-transform/extensions";
import { dedup, prune, meshopt, weld, simplify } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from "meshoptimizer";

const io = new WebIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder
});

export async function undraco(buffer) {
  const length = new DataView(buffer).getUint32(12, true);
  if (!new TextDecoder().decode(buffer.slice(20, 20 + length)).includes("KHR_draco")) return buffer;
  const [{ GLTFLoader }, { DRACOLoader }, { GLTFExporter }] = await Promise.all(["GLTFLoader", "DRACOLoader"].map(n => import(`three/addons/loaders/${n}.js`)).concat(import("three/addons/exporters/GLTFExporter.js")));
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/libs/draco/gltf/"));
  const gltf = await loader.parseAsync(buffer.slice(0), "");
  return new GLTFExporter().parseAsync(gltf.scene, { binary: true, animations: gltf.animations });
}
function abortIfNeeded(signal) {
  if (signal?.aborted) throw new DOMException("Compression cancelled.", "AbortError");
}
function emit(onProgress, percent, label) { onProgress?.({ percent, label }); }
function getStats(document) {
  let triangles = 0;
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const position = primitive.getAttribute("POSITION");
      if (!position) continue;
      const count = primitive.getIndices()?.getCount() ?? position.getCount();
      const mode = primitive.getMode();
      if (mode === 4) triangles += Math.floor(count / 3);
      else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2);
    }
  }
  return { triangles, textures: document.getRoot().listTextures().length };
}
async function optimizeTextures(document, maxEdge, convertWebP, signal, onProgress) {
  const textures = document.getRoot().listTextures();
  let changed = 0, options_skipped = 0;
  for (let i = 0; i < textures.length; i++) {
    abortIfNeeded(signal);
    const texture = textures[i];
    const source = texture.getImage();
    if (!source) continue;
    const mime = texture.getMimeType() || "image/png";
    if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) continue;
    let bitmap;
    try {
      bitmap = await createImageBitmap(new Blob([source], { type: mime }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      let width = bitmap.width, height = bitmap.height;
      const scale = Math.min(1, maxEdge / Math.max(width, height));
      const targetW = Math.max(1, Math.round(width * scale));
      const targetH = Math.max(1, Math.round(height * scale));
      if (scale < 1 || (convertWebP && mime !== "image/webp")) {
        const canvas = globalThis.document.createElement("canvas");
        canvas.width = targetW; canvas.height = targetH;
        const ctx = canvas.getContext("2d", { alpha: true });
        if (!ctx) throw new Error("Could not create a texture conversion canvas.");
        ctx.drawImage(bitmap, 0, 0, targetW, targetH);
        const targetMime = convertWebP ? "image/webp" : mime;
        const blob = await new Promise((resolve, reject) => {
          canvas.toBlob(b => b ? resolve(b) : reject(new Error("Texture conversion failed.")), targetMime, targetMime === "image/webp" ? 0.82 : undefined);
        });
        // Safari may silently return PNG for WebP, so trust blob.type. Never grow a texture that was not resized.
        if (scale < 1 || blob.size < source.byteLength) {
          texture.setImage(new Uint8Array(await blob.arrayBuffer()));
          texture.setMimeType(blob.type);
          changed++;
        }
      }
      bitmap.close();
    } catch (error) {
      if (bitmap) bitmap.close();
      options_skipped++;
      // Keep an unsupported or undecodable texture untouched rather than corrupting it.
    }
    emit(onProgress, 18 + Math.round(((i + 1) / Math.max(1, textures.length)) * 30), "Optimizing textures…");
  }
  if (textures.some(t => t.getMimeType() === "image/webp")) document.createExtension(EXTTextureWebP).setRequired(true);
  return { changed, skipped: options_skipped };
}
export async function inspectGLB(buffer) {
  const doc = await io.readBinary(new Uint8Array(buffer));
  return { ...getStats(doc), animations: doc.getRoot().listAnimations().length };
}
export async function compressGLB(buffer, options, signal, onProgress) {
  abortIfNeeded(signal);
  emit(onProgress, 5, "Reading GLB…");
  await MeshoptEncoder.ready;
  const document = await io.readBinary(new Uint8Array(buffer));
  abortIfNeeded(signal);
  const before = getStats(document);
  emit(onProgress, 16, "Reading model complete");
  const tex = await optimizeTextures(document, Number(options.textureSize), Boolean(options.webp), signal, onProgress);
  abortIfNeeded(signal);
  if (options.prune) {
    emit(onProgress, 53, "Removing unused data…");
    await document.transform(dedup(), prune());
  }
  abortIfNeeded(signal);
  if (options.ratio < 1) {
    await MeshoptSimplifier.ready;
    await document.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: options.ratio, error: 0.01 }));
  }
  if (options.meshopt) {
    emit(onProgress, 70, "Compressing geometry and animation data…");
    await document.transform(meshopt({ encoder: MeshoptEncoder, level: options.level || "medium" }));
  }
  abortIfNeeded(signal);
  emit(onProgress, 88, "Writing optimized GLB…");
  const output = await io.writeBinary(document);
  abortIfNeeded(signal);
  emit(onProgress, 100, "Compression complete");
  return { output, before, after: getStats(document), convertedTextures: tex.changed, skippedTextures: tex.skipped, animations: document.getRoot().listAnimations().length };
}

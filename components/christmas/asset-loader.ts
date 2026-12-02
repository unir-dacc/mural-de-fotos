import { DataTexture, EquirectangularReflectionMapping, Mesh, RepeatWrapping, SRGBColorSpace, Texture, Vector3, type Group } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { assetUrl, type AssetManifest } from "@/lib/christmas/asset-manifest";
import { disposeObjects } from "./dispose-graphics";
import type { Attachment } from "./vegetation";

export type TreeAssets = {
  model: Group;
  ornaments: Attachment[];
  lights: Attachment[];
  normal?: Texture;
  occlusion?: Texture;
  environment?: DataTexture;
  sprig?: Texture;
};

async function request(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Graphics response ${response.status}`);
  return response;
}

function attachments(rows: unknown): Attachment[] {
  if (!Array.isArray(rows) || rows.length > 256) throw new Error("Invalid attachment list");
  return rows.map((row) => {
    if (!Array.isArray(row) || row.length !== 7 || !row.every(Number.isFinite)) throw new Error("Invalid attachment");
    return { position: new Vector3(row[0], row[1], row[2]), root: new Vector3(row[3], row[4], row[5]), phase: row[6] };
  });
}

async function texture(url: string, signal: AbortSignal) {
  const blobURL = URL.createObjectURL(await (await request(url, signal)).blob());
  try {
    const image = new Image();
    image.src = blobURL;
    await image.decode();
    signal.throwIfAborted();
    const result = new Texture(image);
    result.wrapS = result.wrapT = RepeatWrapping;
    result.needsUpdate = true;
    return result;
  } finally {
    URL.revokeObjectURL(blobURL);
  }
}

export function disposeTree(tree: TreeAssets) {
  disposeObjects(tree.model);
  tree.normal?.dispose();
  tree.occlusion?.dispose();
  tree.environment?.dispose();
  tree.sprig?.dispose();
}

export async function loadTree(manifest: AssetManifest, level: string, detail: number, signal: AbortSignal): Promise<TreeAssets> {
  const [binary, data] = await Promise.all([
    request(assetUrl(manifest, level + ".glb"), signal).then((response) => response.arrayBuffer()),
    request(assetUrl(manifest, "attachments.json"), signal).then((response) => response.json()),
  ]);
  const ornaments = attachments(data.ornaments);
  const lights = attachments(data.lights);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene: model } = await loader.parseAsync(binary, "");
  const result: TreeAssets = { model, ornaments, lights };
  try {
    let meshes = 0;
    model.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      const geometry = object.geometry;
      const root = geometry.getAttribute("_branchroot");
      const phase = geometry.getAttribute("_branchphase");
      if (!root || root.itemSize !== 3 || !phase || phase.itemSize !== 1) throw new Error("Missing wind attributes");
      geometry.setAttribute("branchRoot", root);
      geometry.setAttribute("branchPhase", phase);
      meshes++;
    });
    if (!meshes) throw new Error("Empty tree");
    if (model.getObjectByName("Needle_cards")) {
      result.sprig = await texture(assetUrl(manifest, "sprig.webp"), signal);
      result.sprig.colorSpace = SRGBColorSpace;
      result.sprig.flipY = false;
    }
    if (detail >= 4) {
      result.normal = await texture(assetUrl(manifest, "normal.webp"), signal);
      result.occlusion = await texture(assetUrl(manifest, "ao.webp"), signal);
      const bytes = await (await request(assetUrl(manifest, "studio.hdr"), signal)).arrayBuffer();
      const parsed = new RGBELoader().parse(bytes);
      result.environment = new DataTexture(parsed.data, parsed.width, parsed.height, undefined, parsed.type);
      result.environment.mapping = EquirectangularReflectionMapping;
      result.environment.needsUpdate = true;
    }
    signal.throwIfAborted();
    return result;
  } catch (error) {
    disposeTree(result);
    throw error;
  }
}

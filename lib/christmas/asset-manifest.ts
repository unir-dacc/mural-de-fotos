export const basePath = "/mural";

export type Asset = { path: string; sha256: string; bytes: number };
export type AssetManifest = { schema: 1; assets: Record<string, Asset> };

export const graphicsDirectory = `${basePath}/christmas`;

export function parseManifest(value: unknown): AssetManifest {
  const manifest = value as Partial<AssetManifest> | null;
  if (manifest?.schema !== 1 || !manifest.assets || typeof manifest.assets !== "object") {
    throw new Error("Invalid graphics manifest");
  }
  for (const mandatory of ["tree.webp", "tree-loop.webp", "garland.webp", "attachments.json",
    "medium.glb", "high.glb", "ultra.glb", "extreme.glb", "normal.webp", "ao.webp", "studio.hdr"]) {
    if (!Object.hasOwn(manifest.assets, mandatory)) throw new Error("Incomplete graphics manifest");
  }
  for (const asset of Object.values(manifest.assets)) {
    if (!asset || !/^[-a-z0-9]+-[a-f0-9]{16}\.(glb|json|webp|hdr)$/.test(asset.path) ||
        !/^[a-f0-9]{64}$/.test(asset.sha256) || !asset.path.includes("-" + asset.sha256.slice(0, 16) + ".") ||
        !Number.isSafeInteger(asset.bytes) || asset.bytes <= 0) {
      throw new Error("Invalid graphics asset");
    }
  }
  return manifest as AssetManifest;
}

export function assetUrl(manifest: AssetManifest, name: string) {
  const asset = Object.hasOwn(manifest.assets, name) ? manifest.assets[name] : undefined;
  if (!asset) throw new Error(`Missing graphics asset ${name}`);
  return `${graphicsDirectory}/${asset.path}`;
}

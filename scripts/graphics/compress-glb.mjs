import { readFile, writeFile } from "node:fs/promises";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";

const [source, destination] = process.argv.slice(2);
const file = await readFile(source);
if (file.readUInt32LE(0) !== 0x46546c67 || file.readUInt32LE(4) !== 2) throw new Error("Invalid GLB");
const length = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + length));
const binary = file.subarray(28 + length);
const extension = "EXT_meshopt_compression";
const align = (n) => (n + 3) & ~3;
const chunks = [];
let lengthOut = 0;

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
for (const [index, view] of gltf.bufferViews.entries()) {
  const offset = view.byteOffset ?? 0;
  const raw = binary.subarray(offset, offset + view.byteLength);
  const accessor = gltf.accessors.find((entry) => entry.bufferView === index);
  if (!accessor || accessor.byteOffset || raw.length % accessor.count) throw new Error("Unsupported buffer view");
  const stride = raw.length / accessor.count;
  const mode = view.target === 34963 ? "TRIANGLES" : "ATTRIBUTES";
  const compressed = MeshoptEncoder.encodeGltfBuffer(raw, accessor.count, stride, mode);
  const verification = new Uint8Array(raw.length);
  MeshoptDecoder.decodeGltfBuffer(verification, accessor.count, stride, compressed, mode);
  // Index triangles may be rotated without changing their winding or shape.
  if (mode === "ATTRIBUTES" && !raw.equals(Buffer.from(verification))) throw new Error("Meshopt verification failed");
  view.buffer = 1;
  view.extensions = { [extension]: {
    buffer: 0, byteOffset: lengthOut, byteLength: compressed.length,
    byteStride: stride, count: accessor.count, mode, filter: "NONE",
  } };
  if (mode === "ATTRIBUTES") view.byteStride = stride;
  chunks.push(Buffer.from(compressed), Buffer.alloc(align(compressed.length) - compressed.length));
  lengthOut += align(compressed.length);
}
gltf.buffers = [{ byteLength: lengthOut }, { byteLength: binary.length, extensions: { [extension]: { fallback: true } } }];
gltf.extensionsUsed = [...new Set([...(gltf.extensionsUsed ?? []), extension])];
gltf.extensionsRequired = [...new Set([...(gltf.extensionsRequired ?? []), extension])];
const json = Buffer.from(JSON.stringify(gltf));
const header = Buffer.alloc(20);
header.writeUInt32LE(0x46546c67);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(28 + align(json.length) + lengthOut, 8);
header.writeUInt32LE(align(json.length), 12);
header.writeUInt32LE(0x4e4f534a, 16);
const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(lengthOut);
binHeader.writeUInt32LE(0x004e4942, 4);
await writeFile(destination, Buffer.concat([header, json, Buffer.alloc(align(json.length) - json.length, 32), binHeader, ...chunks]));

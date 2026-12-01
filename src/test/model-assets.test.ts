import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

it("ships complete, unmodified model chunks that Android can serve as files", () => {
  const root = resolve(process.cwd(), "public/imgly-model");
  const resources = JSON.parse(readFileSync(resolve(root, "resources.json"), "utf8")) as Record<string, {
    size: number; chunks: { name: string; hash: string; offsets: [number, number] }[];
  }>;
  expect(resources["/models/isnet_quint8"]).toBeDefined();
  expect(resources["/onnxruntime-web/ort-wasm-simd-threaded.wasm"]).toBeDefined();
  for (const resource of Object.values(resources)) {
    let size = 0;
    for (const chunk of resource.chunks) {
      // Capacitor sends extensionless asset requests to index.html.
      expect(chunk.name).toMatch(/\.bin$/);
      const bytes = readFileSync(resolve(root, chunk.name));
      expect(bytes.length).toBe(chunk.offsets[1] - chunk.offsets[0]);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(chunk.hash);
      size += bytes.length;
    }
    expect(size).toBe(resource.size);
  }
});

// MapLibre 6 parses map data in a worker file that bundlers do not include. Without it the maps show
// pictures but no outlines, labels or drawings. The file is served from public/ next to the module it imports.
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const target = path.join(root, "public", "maplibre");
mkdirSync(target, { recursive: true });
for (const file of ["maplibre-gl-worker.mjs", "maplibre-gl-shared.mjs"]) {
  copyFileSync(path.join(root, "node_modules", "maplibre-gl", "dist", file), path.join(target, file));
}

/**
 * Convert DWG bytes to DXF using LibreDWG compiled to WebAssembly.
 * Usage: node dwgToDxf.mjs <input.dwg> <output.dxf>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LibreDwg } from '@mlightcad/libredwg-web';

const here = path.dirname(fileURLToPath(import.meta.url));
const wasmDir = path.join(here, '../node_modules/@mlightcad/libredwg-web/wasm');

async function main() {
  const input = process.argv[2];
  const output = process.argv[3];
  if (!input || !output) {
    process.stderr.write('Usage: node dwgToDxf.mjs <input.dwg> <output.dxf>\n');
    process.exit(2);
  }
  if (!fs.existsSync(input)) {
    throw new Error(`DWG not found: ${input}`);
  }
  const libredwg = await LibreDwg.create(wasmDir);
  const dwgBytes = fs.readFileSync(input);
  const dxfBytes = libredwg.dwg_write_dxf(dwgBytes);
  if (!dxfBytes || !dxfBytes.length) {
    throw new Error('LibreDWG could not convert this DWG to DXF');
  }
  fs.mkdirSync(path.dirname(output) || '.', { recursive: true });
  fs.writeFileSync(output, Buffer.from(dxfBytes));
  process.stdout.write(JSON.stringify({ ok: true, bytes: dxfBytes.length }) + '\n');
}

main().catch((err) => {
  process.stderr.write(String(err && err.message ? err.message : err) + '\n');
  process.exit(1);
});

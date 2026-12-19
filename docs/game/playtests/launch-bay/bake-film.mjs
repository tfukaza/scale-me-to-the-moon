// Bake both deck states together so the retaining shoe stays fixed as a film arrives.
// Run with node docs/game/playtests/launch-bay/bake-film.mjs [--verify].
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { artStudio } from '../../../../tools/art/lunar/studio.mjs';
import { raster } from '../../../../tools/art/lunar/raster.mjs';
import { outlineCargo } from '../../../../tools/art/lunar/cargo-outline.mjs';

const studio = new URL('../../../../tools/art/lunar/', import.meta.url);
const require = createRequire(new URL('package.json', studio));
const { PNG } = require('pngjs');
const { chromium } = require('playwright');
const output = new URL('film.cjs', import.meta.url);
process.chdir(fileURLToPath(studio));

// The existing studio intercepts the module imports inside Chromium. No port or server.
async function bake({ loaded, scale }) {
  const T = await import('three');
  const { releaseFrame } = await import('/models.js');
  const { dark, iron, pewter, nickel, lamp } = await import('/mechanics.js');
  const ink = 0x0c1821,
    teal = 0x14777c,
    sea = 0x50c2b3;
  const steel = 0xd5dfdc,
    mint = lamp(0x80ffce);
  return releaseFrame(
    (m) => {
      function plate(size, chamfer, base, height, color) {
        const a = size / 2,
          b = a - chamfer;
        const path = new T.Shape(
          [
            [-b, -a],
            [b, -a],
            [a, -b],
            [a, b],
            [b, a],
            [-b, a],
            [-a, b],
            [-a, -b],
          ].map(([x, y]) => new T.Vector2(x, y)),
        );
        const face = new T.ExtrudeGeometry(path, { depth: height, bevelEnabled: false });
        m.part(face, 0, 0, base, color).rotation.x = -Math.PI / 2;
      }

      // Ground-contact shoe with a sunken spindle and two guides.
      plate(16, 1.5, 0, 1.2, iron);
      plate(16, 1.5, 1.2, 0.8, pewter);
      plate(14.5, 1.2, 2, 0.25, ink);
      for (const s of [-1, 1]) {
        m.block(s * 7.45, 0, 2, 1.15, 11.6, 1.7, nickel);
        for (const tip of [-4, 4]) m.block(s * 7.45, tip, 3.7, 1.18, 1.45, 0.15, iron);
      }
      if (!loaded) {
        m.ring(0, 0, 2.4, 5.6, 0.58, 0x657986);
        m.post(0, 0, 2.25, 2, 0.9, nickel);
        m.post(0, 0, 3.15, 1.18, 0.12, ink);
        return;
      }

      // Cartridge foot fits between the two fixed rails. The lip overhangs both.
      plate(13.6, 1, 2.25, 1.6, dark);
      plate(16, 1.6, 3.85, 3.75, teal);
      plate(16, 1.6, 7.6, 0.65, sea);
      plate(15, 1.6, 8.25, 0.25, ink);

      // A strip of the leader peeks through the right wall. Its perforations
      // expose an ivory backing behind the black film.
      m.box(8.05, 0, 4.2, 0.2, 12, 3.1, lamp(0xfff2cd));
      const strip = new T.Shape();
      strip.moveTo(-6, 0);
      strip.lineTo(6, 0);
      strip.lineTo(6, 3.1);
      strip.lineTo(-6, 3.1);
      strip.closePath();
      for (const x of [-4.3, -1.4, 1.4, 4.3]) {
        const hole = new T.Path();
        hole.moveTo(x - 0.97, 0.55);
        hole.lineTo(x - 0.97, 2.55);
        hole.lineTo(x + 0.97, 2.55);
        hole.lineTo(x + 0.97, 0.55);
        hole.closePath();
        strip.holes.push(hole);
      }
      m.part(
        new T.ExtrudeGeometry(strip, { depth: 0.2, bevelEnabled: false }),
        8.15,
        0,
        4.2,
        ink,
      ).rotation.y = Math.PI / 2;
      m.box(4.3, 8.1, 3.95, 3.9, 0.26, 4.2, lamp(0xffedc9));
      m.box(4.5, 8.3, 3.95, 2.05, 0.16, 4.2, lamp(0xf34e43));
      m.block(-3.6, 8.11, 4.5, 3.6, 0.3, 2.2, iron);

      // Turned film reel, with real openings over the dark roll and a keyed hub.
      m.post(0, 0, 8.5, 7.4, 0.85, dark);
      const wheel = new T.Shape().absarc(0, 0, 7.5, 0, 2 * Math.PI, false);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * 0.25 + (i * 2 * Math.PI) / 5;
        const hole = new T.Path();
        hole.absarc(4.8 * Math.cos(a), 4.8 * Math.sin(a), 1.65, 0, 2 * Math.PI, true);
        wheel.holes.push(hole);
      }
      const flange = new T.ExtrudeGeometry(wheel, { depth: 0.65, bevelEnabled: false });
      m.part(flange, 0, 0, 9.35, steel).rotation.x = -Math.PI / 2;
      m.ring(0, 0, 9.95, 7.05, 0.55, nickel);
      m.post(0, 0, 10, 2.85, 0.7, ink);
      m.drum(0, 0, 10.7, 1.95, 0.55, mint);
    },
    40,
    36,
    20,
    21.5,
    scale,
  ).data;
}

const frames = {};
let footprint;
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await artStudio(browser);
  for (const key of ['film', 'cradle']) {
    const scale = 8;
    const data = await page.evaluate(bake, { loaded: key === 'film', scale });
    const supersampled = PNG.sync.read(Buffer.from(data, 'base64'));
    const image = outlineCargo(raster(supersampled, scale, key));
    const cell = new PNG({ width: 26, height: 22 });
    for (let i = 0; i < image.width * image.height; i++) {
      if (!image.data[i * 4 + 3]) continue;
      const u = (i % image.width) - 7,
        v = Math.floor(i / image.width) - 7;
      assert(u >= 0 && u < cell.width && v >= 0 && v < cell.height, key + ' clipped at ' + [u, v]);
    }
    PNG.bitblt(image, cell, 7, 7, cell.width, cell.height, 0, 0);
    // The empty socket casts less shadow, but its lower silhouette must stay put.
    const shoe = cell.data.subarray(-5 * cell.width * 4).filter((_, i) => i % 4 === 3);
    assert(shoe.includes(255), 'Floating shoe');
    if (footprint) assert(footprint.equals(shoe), 'Load moved the cradle');
    footprint = shoe;
    frames[key] = 'data:image/png;base64,' + PNG.sync.write(cell).toString('base64');
  }
} finally {
  await browser.close();
}
const source =
  '// Generated by bake-film.mjs. 26 × 22 art pixels, bottom centre anchor.\nmodule.exports = ' +
  JSON.stringify(frames, null, '\t') +
  ';\n';
if (process.argv.includes('--verify')) assert.equal(readFileSync(output, 'utf8'), source);
else writeFileSync(output, source);

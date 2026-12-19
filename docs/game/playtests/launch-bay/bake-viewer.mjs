// Orthographic editing table. The glass is tilted perpendicular to the
// viewing axis so a native game pixel maps to one clear pixel of the film.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFileSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { artStudio } from '../../../../tools/art/lunar/studio.mjs';
import { raster } from '../../../../tools/art/lunar/raster.mjs';

const studio = new URL('../../../../tools/art/lunar/', import.meta.url);
const require = createRequire(new URL('package.json', studio));
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
process.chdir(fileURLToPath(studio));

async function model({ w, h, r, width, height, cy, scale, frame }) {
  const T = await import('three');
  const { releaseFrame } = await import('/models.js');
  const { dark, iron, pewter, nickel, ivory, lamp, panel } = await import('/mechanics.js');
  const roll = Math.asin(14 / 24),
    angle = Math.PI / 4,
    sine = Math.sin(roll),
    cos = Math.cos(roll);
  const center = h / 2 + 18,
    arms = w / 2 + r + 8,
    body = arms + r + 5;
  const turn = new T.Quaternion().setFromEuler(new T.Euler(-roll, angle, 0, 'YXZ'));
  const place = new T.Vector3(0, center, 0);
  const yaw = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), angle);
  const steel = 0x526673,
    enamel = 0x215767,
    black = 0x081320,
    brass = 0xf6b363;
  return releaseFrame(
    (m, count, move, scene) => {
      function rotate(first, q, offset) {
        for (let i = first; i < count(); i++) {
          const part = scene.children[i];
          part.position.applyQuaternion(q).add(offset);
          part.quaternion.premultiply(q);
        }
      }
      let first = count();
      // Feet, shock isolation, lamp rail and a slotted cooling grille.
      for (const s of [-1, 1]) {
        for (const z of [-12, 12]) {
          m.block(s * (body - 15), z, 0, 19, 12, 4, dark);
          m.block(s * (body - 15), z, 4, 17, 10, 4, steel);
        }
        m.block(s * (body - 16), 0, 8, 12, 14, center - 8, iron);
      }
      m.block(0, 0, 7, 2 * body - 10, 34, 4, iron);
      m.block(0, 0, 11, 2 * body - 14, 33, 3, steel);
      m.block(0, 17, 8, w + 10, 2, 5, dark);
      for (let u = -w / 2; u <= w / 2; u += 4) m.box(u, 18.2, 8.6, 1.4, 0.6, 4, nickel);
      rotate(first, yaw, new T.Vector3());
      first = count();
      function cast(x, y, z, width, height, depth, corner, finish) {
        const face = panel(x, y, width, height, corner);
        m.part(new T.ExtrudeGeometry(face, { depth, bevelEnabled: false }), 0, z, 0, finish);
      }
      // Recessed glass with a raised surround. Both stock widths have the
      // same screws, seams, handles and full-size film perforations.
      cast(0, 0, -15, 2 * body, h + 16, 10, 7, iron);
      cast(0, 0, -5, 2 * body, h + 15, 2, 6, nickel);
      cast(0, 0, -3, 2 * body - 2, h + 13, 3, 5, enamel);
      cast(0, 0, 0, w + 12, h + 14, 1.3, 4, steel);
      cast(0, 0, 1.3, w + 10, h + 12, 1, 2, black);
      cast(0, 0, 2.3, w + 4, h + 3, 0.6, 1, pewter);
      cast(0, 0, 2.9, w, h, 0.4, 0, black);
      for (const s of [-1, 1]) {
        for (let i = -w / 2 + 3; i < w / 2; i += 7)
          m.box(i, 2.5, s * (h / 2 + 4) - 1, 3.8, 0.4, 2, lamp(0x9cadb1));
        const x = s * arms;
        const axle = (z, radius, depth, mat) => {
          const o = m.part(new T.CylinderGeometry(radius, radius, depth, 40), x, z, 3, mat);
          o.rotation.x = Math.PI / 2;
        };
        axle(0, r + 2.4, 1.8, iron);
        axle(1.3, r + 1.6, 1.4, brass);
        axle(2.8, r + 0.2, 2, black);
        const rim = new T.Shape();
        rim.absarc(0, 0, r - 0.6, 0, Math.PI * 2, false);
        for (let i = 0; i < 5; i++) {
          const a = ((i + frame / 6) * Math.PI * 2) / 5;
          const hole = new T.Path();
          hole.absarc(0.61 * r * Math.cos(a), 0.61 * r * Math.sin(a), 0.205 * r, 0, Math.PI * 2, true);
          rim.holes.push(hole);
        }
        m.part(new T.ExtrudeGeometry(rim, { depth: 0.9, bevelEnabled: false }), x, 4, 3, nickel);
        axle(5.2, 3.5, 1.6, iron);
        axle(6.4, 1.7, 1.8, brass);
        // Physical step paddles on the bezel.
        const y = -h / 2 + 3;
        cast(x, y, 0, 2 * r, 10, 1.5, 3, dark);
        cast(x, y, 1.5, 2 * r - 3, 8, 1, 2, pewter);
        const face = new T.Shape(
          [
            [-3, -3],
            [3, 0],
            [-3, 3],
          ].map(([a, b]) => new T.Vector2(x + s * a, y + b)),
        );
        m.part(new T.ExtrudeGeometry(face, { depth: 0.4, bevelEnabled: false }), 0, 2.6, 0, lamp(ivory));
        for (const j of [-1, 1])
          for (const v of [-1, 1]) {
            const bolt = m.part(
              new T.CylinderGeometry(1.18, 1.18, 1, 10),
              x + j * (r + 2),
              0.4,
              v * (h / 2 + 2),
              nickel,
            );
            bolt.rotation.x = Math.PI / 2;
          }
        for (let i = 0; i < 3; i++)
          m.box(x + 5 * i - 5, 0.3, h / 2, 3, 0.7, 2, i === 1 ? lamp(0x77f0c0) : iron);
      }
      rotate(first, turn, place);
    },
    width,
    height,
    width / 2,
    cy + center * cos,
    scale,
  ).data;
}

const frames = {},
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await artStudio(browser);
  for (const [name, w, h, r] of [
    ['viewer', 120, 56, 14],
    ['compact', 80, 38, 10],
  ]) {
    const width = w + 4 * r + 34,
      height = h + 50,
      cy = h / 2 + 21,
      scale = 4;
    let base;
    for (let frame = 0; frame < 6; frame++) {
      const data = await page.evaluate(model, { w, h, r, width, height, cy, scale, frame });
      const result = raster(PNG.sync.read(Buffer.from(data, 'base64')), scale, name);
      if (frame === 0) {
        base = result;
        frames[name] = 'data:image/png;base64,' + PNG.sync.write(base).toString('base64');
      } else {
        // Both spools are driven from the same shaft. Store only the hub
        // and cut-outs of the second pose and reuse at the opposite end.
        const side = r * 2;
        const cell = new PNG({ width: side, height: side });
        PNG.bitblt(result, cell, width / 2 + w / 2 + 8, cy - 3 - r, side, side, 0, 0);
        frames[name + frame] = 'data:image/png;base64,' + PNG.sync.write(cell).toString('base64');
      }
    }
  }
} finally {
  await browser.close();
}
const output = new URL('viewer.cjs', import.meta.url);
const data =
  '// Generated by bake-viewer.mjs. Native editing table and spool cutouts.\nmodule.exports = ' +
  JSON.stringify(frames, null, 2) +
  ';\n';
if (process.argv.includes('--verify')) assert.equal(readFileSync(output, 'utf8'), data);
else writeFileSync(output, data);

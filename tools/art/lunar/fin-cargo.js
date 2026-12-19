// Reuse the metal kit fixture and both workshop papers. The revised
// drawing has a taller outboard tip and a recessed trailing edge.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { kitCarrier, kitBed, kitFins } from './kit-cargo.js';
import { gridTicket, gridReceipt, gridBed } from './grid-cargo.js';
import { nickel, lamp } from './mechanics.js';

// Bright enamel keeps the edges visible against a dark blue cabinet.
const blue = new T.MeshStandardMaterial({ color: 0x549fe6, emissive: 0x208cff, emissiveIntensity: 0.47 });
const orange = new T.MeshStandardMaterial({ color: 0xff6721, emissive: 0xff4810, emissiveIntensity: 0.38 });

function clippedFins(m) {
	for (const sign of [-1, 1]) {
		const z = -sign * 3.5;
		m.block(4 * sign, z, kitBed, 7.8, 5.1, 1.8, nickel);
		const face = (points, offset, depth, finish) => {
			const outline = new T.Shape(points.map(([x, h]) => new T.Vector2(x * sign, h)));
			const slab = new T.ExtrudeGeometry(outline, { bevelEnabled: false, depth });
			m.part(slab, 0, z + offset, kitBed, finish);
		};
		face([[0.4, 1.8], [7.9, 1.8], [7.9, 14.5], [4.6, 14.5], [0.4, 8.2]], -1.7, 3.4, orange);
		m.box(sign * 6.25, z, kitBed + 14.5, 3.3, 3.4, 1.7, lamp(0xffdb82));
		face([[0.4, 5], [7.9, 5], [7.9, 7], [0.4, 7]], 1.7, 0.35, lamp(0xfff7dc));
	}
}

export function finCargoFrame(index, selected, reverse) {
	return releaseFrame((m, count, move, scene) => {
		const start = count();
		kitCarrier(m, false);
		const insert = count();
		if (index === 1) kitFins(m, blue);
		else if (index === 2) clippedFins(m);
		else {
			(index === 0 ? gridTicket : gridReceipt)(m);
			move(insert, kitBed - gridBed);
		}
		const point = new T.Vector3();
		for (let i = start; i < count(); i++) {
			const mesh = scene.children[i];
			mesh.renderOrder = reverse ? count() - i : i;
			if (mesh.userData.band) mesh.material = lamp(selected ? 0x7effc3 : 0x557087);
			mesh.updateMatrix();
			const position = mesh.geometry.attributes.position;
			for (let j = 0; j < position.count; j++) {
				point.fromBufferAttribute(position, j).applyMatrix4(mesh.matrix);
				if (Math.max(Math.abs(point.x), Math.abs(point.z)) > 6 * Math.SQRT2 + 0.0001 || point.y > 20)
					throw new Error('Outside carrier at ' + point.toArray());
			}
		}
	}, 32, 36, 16, 24, 6).data;
}

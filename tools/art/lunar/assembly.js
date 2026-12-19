import * as T from 'three';
const clamp = (x) => Math.max(0, Math.min(1, x));
// Classify in assembled world space, before lifting the parts off their seats.
export function assemble(scene, first, m, art, i) {
	if (i === 11 || i === 12) return;
	const parts = scene.children.slice(first);
	const bounds = new T.Box3();
	const boxes = parts.map((p) => {
		const b = new T.Box3().setFromObject(p);
		bounds.union(b);
		return b;
	});
	const height = bounds.max.y - bounds.min.y;
	const small = art.startsWith('pod-');
	// The tall tape and fiche drums fit the casing with a short lift. Longer
	// assembly strokes take the upper rim outside the registered cell.
	const stroke = small ? 6 : (art === 'elasticsearch' || art === 'kafka') ? 5 : 14;
	const base = art === 'crane' ? 0 : bounds.min.y;
	const core = scene.children.length;
	if (art !== 'crane' && !small && height > 30) {
		const y = base + height * 0.14;
		m.block(0, 0, y, 28, 21, 4, 0x273948);
		for (let k = -1; k <= 1; k++) {
			m.post(k * 9, 0, y + 4, 3.8, height * 0.22, 0x997052);
			m.ring(k * 9, 0, y + height * 0.21, 4, 1, 0xd0c291);
			m.block(k * 9, 10, y + 4, 6, 2, height * 0.17, 0x40877e);
		}
	}
	for (let j = 0; j < parts.length; j++) {
		const p = parts[j],
			b = boxes[j];
		if (b.isEmpty()) continue;
		const c = b.getCenter(new T.Vector3());
		const h = (c.y - base) / height;
		const shell = h > 0.18 && (Math.max(Math.abs(c.x), Math.abs(c.z)) > 23 || b.max.y - b.min.y > height * 0.45);
		let stage = small && j === 0 ? 0 : h < 0.18 ? 0 : h > 0.73 ? 4 : shell ? 3 : h > 0.44 ? 2 : 1;
		if (art === 'crane') stage = p.userData.stage ?? 0;
		if (art === 'docker' && c.y > 46) stage = c.y > 68 ? 4 : c.y > 57 ? 3 : 2;
		if (art === 'client') {
   if (b.min.x < -35) stage = c.x < -60 ? 4 : 3;
   else if (c.y > 40) stage = 2;
  }
		if (art === 'rabbitmq' && c.y > 55) stage = 4;
		if (i < 12) {
			const t = clamp((i - stage * 1.85 + 0.7) / 3.5);
			p.visible = t > 0;
			p.position.y += (1 - t * t) * stroke;
			if (shell && art !== 'crane') p.position.x += Math.sign(c.x) * (1 - t) * 10;
			if (t < 0.55 && p.material?.clone) {
				p.material = p.material.clone();
				p.material.transparent = true;
				p.material.opacity = 0.4 + t;
				p.material.userData.temporary = true;
			}
		} else {
			const t = clamp((i - 12 - (4 - stage) * 0.36) / 4);
			const fall = t * t;
			const pivot = new T.Vector3(c.x, base, c.z);
			p.position.sub(pivot);
			const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), fall * (c.x > 0 ? 1 : -1) * 0.12);
			p.position.applyQuaternion(q).add(pivot);
			p.quaternion.premultiply(q);
			p.position.y -= fall * (b.min.y - base) * 0.83;
			p.scale.y *= 1 - 0.55 * fall;
		}
	}
	for (let j = core; j < scene.children.length; j++) scene.children[j].visible = i >= 2 && i < 8;
}

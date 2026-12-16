import { celery } from './dispatch.js';
import { clockwork } from './clockwork.js';
import { releaseFrame } from './models.js';

// Keep RabbitMQ's original pneumatic timing and Celery's cam profile. The
// campaign uses an oxide paint stripe and a parkerized green steel press.
// Refinish geometry before lighting. Preserve the worker's well clip plane.
const materials = new Map([
	[0xe88556, 0x885143],
	[0xffb787, 0xbab2a4],
	[0x994734, 0x533c39],
	[0xbc8763, 0x90867b],
	[0x98c859, 0x707f72],
	[0x709b48, 0x46583f],
	[0x466747, 0x313b35],
	[0xcbe58c, 0xa6afa2],
	[0xb48360, 0x88877e],
	[0xc28854, 0x76838a],
	[0xe0aa70, 0xa1a8a7],
	[0xbc804c, 0x637479],
	[0xffd39a, 0xb5b9ad],
	[0xf1c18a, 0x9da6a6],
	[0xffce91, 0xc6cacc],
]);
const variants = new Map();
const tape = [new Map(), new Map()];
export function dispatchFrame(name, step, reverse = false) {
	return releaseFrame(
		(m, count, move, scene) => {
			const first = count();
			const express = name === 'express';
			if (name === 'celery' || express) celery(m, step);
			else clockwork(m, name, step);
			for (const mesh of scene.children.slice(first)) {
				const source = mesh.material;
				// Repaint the actual incoming straps. The ram, elevator and
				// gravity chute retain their original depth and clipping planes.
				if (mesh.userData.tape && step <= 12) {
					const colors = tape[Number(express)];
					if (!colors.has(source)) {
						const stripe = source.clone();
						stripe.color.setHex(express ? 0xc33341 : 0x208d83);
						colors.set(source, stripe);
					}
					mesh.material = colors.get(source);
					// Split the urgent lid strap around a bare strip of nickel.
					if (express && mesh.geometry.parameters.depth > 1) {
						const offset = mesh.geometry.parameters.depth * mesh.scale.z * 0.3;
						mesh.scale.z *= 0.4;
						const other = mesh.clone();
						mesh.position.z -= offset;
						other.position.z += offset;
						scene.add(other);
					}
					continue;
				}
				const paint = materials.get(source.color.getHex());
				if (!paint) continue;
				if (!variants.has(source)) {
					const panel = source.clone();
					panel.color.setHex(paint);
					variants.set(source, panel);
				}
				mesh.material = variants.get(source);
			}
			// Verify the straps against the entire unchanged machine in
			// both orders, including the recessed wall and closing die.
			for (const part of scene.children.slice(first))
				if (part.userData.tape) part.renderOrder = reverse ? -1 : 1;
		},
		160,
		160,
		80,
		110,
		6,
	).data;
}

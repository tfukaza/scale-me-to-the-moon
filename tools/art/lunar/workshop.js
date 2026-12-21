import { shortCrane } from "./short.js"; import { celery } from './dispatch.js';
import { clockwork } from './clockwork.js';
import { nodeRack, nodeLoop, postgres, sqlite } from './guestbook.js';
import { iron, pewter, dark, nickel, ice, lamp, mint } from './mechanics.js';

export function workshop(m, art, motion, tier) {
	const { frame, state, idle, stroke, shake } = motion;
	// These machines are keyed on a cycle of twelve steps, whatever the number of poses in the loop.
	const phase = state === 'idle' ? 0 : motion.phase * 12;
	switch (art) {
		case 'client':
			shortCrane(m, 5*idle+9*stroke+3*shake);
			return [8,0,66];
		case 'nodejs':
			nodeRack(m, tier);
			nodeLoop(m, phase * 2, tier, motion);
			return [0, 0, 30 + 13 * tier + Math.abs(shake) * 3];
		case 'celery':
			celery(m, phase * 2, motion);
			return [0, 16, 75];
		case 'rabbitmq':
			clockwork(m, 'rabbitmq', phase, motion);
			return [20, 10, 74 + 3.5 * Math.abs(shake)];
		case 'sqlite':
		case 'sqlite-read':
			sqlite(m, phase, art === 'sqlite-read', motion);
			return [7, 12, 14];
		case 'postgresql':
		case 'postgresql-replica':
		case 'postgresql-read':
			postgres(m, phase, tier, art !== 'postgresql', motion);
			if (art === 'postgresql-replica') {
				// Twin receiving bands and a synchronized pickup identify the follower.
				for (let i = 0; i < tier; i++) {
					m.ring(0, 0, 18 + i * 11.5, 30, 1.4, 0x44a9b1);
					m.ring(0, 0, 21 + i * 11.5, 30, 0.55, 0x92d3d2);
				}
				m.tube(
					[
						[27, 12, 14],
						[31, 13, 19],
						[31, 13, 25 + tier * 11.5],
					],
					1.4,
					pewter
				);
				m.post(31, 13, 25 + tier * 11.5, 2.3, 3, lamp(ice));
			}
			return [0, 4, 58.5 + tier * 11.5 + 3.5 * Math.abs(shake)];
		case 'node-mount':
		case 'node-server':
		case 'node-cloud':
		case 'pod': {
			// A bare socket keeps the twist locks visible. The physical chassis
			// or virtual host drops into the jaws, exposing the next set above it.
			const socket = art === 'node-mount',
				cloud = art === 'node-cloud';
			const shell = cloud ? 0x77abb3 : 0x38679d;
			m.skid(socket ? pewter : shell);
			const roof = socket ? 12 : 27;
			if (!socket) {
				m.block(0, 0, 12, 57, 57, 13, iron);
				m.block(0, 0, 13, 59, 59, 10, shell);
				m.block(0, 0, 24 + 2 * Math.abs(shake), 58, 58, 2, nickel);
				for (const sign of [-1, 1]) {
					for (let i = 0; i < 7; i++) m.block(sign * 13 + i * 1.7, 29.7, 15, 0.86, 0.6, 6, dark);
					m.smallScrew(sign * 26, 30, 18);
				}
				for (let i = -4; i <= 4; i++) m.block(29.8, i * 4, 15, 0.7, 2, 6, cloud ? 0xa9d9da : dark);
				m.block(0, 30, 16, 12, 0.8, 3, dark);
				m.box(-4 + 8 * stroke, 31, 16.6, 3, 1, 1.7, lamp(ice));
			}
			m.ring(0, 0, roof, 21, 1.5, iron);
			m.hex(0, 0, roof, 16, 1, dark);
			for (const x of [-1, 1])
				for (const z of [-1, 1]) {
					const v = 25 + 1.4 * idle + 4 * stroke + 2 * shake;
					m.block(x * 24, z * 24, roof - 1, 12, 12, 2, iron);
					m.block(x * v, z * v, roof, 6, 6, 4, shell);
					m.post(x * v, z * v, roof + 4, 2, 1, nickel);
					m.box(x * v, z * v, roof + 5, 2, 1, 0.5, lamp(mint));
				}
			if (art === 'pod') pod(m, 'web', 'ready', 1, roof, motion);
			return [25, 25, roof + 5];
		}
		default:
			if (art.startsWith('pod-')) {
				const [, type, stage] = art.split('-');
				pod(m, type, stage, frame / 5, 0, motion);
				return [0, 0, 18];
			}
			throw new Error('Unknown workshop model ' + art);
	}
}

function pod(m, type, stage, progress, y, motion) {
	const height = (stage === 'starting' ? 14 : 16) / Math.sqrt(1 - (14 / 24) ** 2);
	const color = type === 'web' ? 0x488d98 : 0x785e90;
	const light = { starting: 0xf2bc5e, ready: mint, draining: 0xc4a1d6, failed: 0xff6552 }[stage];
	m.block(0, 0, y, 42, 42, height - 1, dark);
	m.block(0, 0, y + 2, 43, 43, height - 5, color);
	m.block(0, 0, y + height - 3 + Math.abs(motion.shake) * 2, 42, 42, 2, nickel);
	for (const x of [-19, 19]) for (const z of [-19, 19]) m.post(x, z, y + 1, 2.3, height - 1, iron);
	for (let i = -3; i <= 3; i++) {
		m.block(22, i * 4, y + 4, 0.9, 1.8, height - 9, dark);
		m.box(i * 4, 22, y + 6, 2.6, 1, 3, i + 3 <= progress * 6 ? lamp(light) : dark);
	}
	m.hex(0, 0, y + height - 1, 17, 1, color);
	m.ring(0, 0, y + height, 10, 0.75, iron);
	for (let i = 0; i < 6; i++) {
		const a = (i * Math.PI) / 3 + motion.stroke;
		m.strut([0, 0, y + height], [Math.sin(a) * 11, Math.cos(a) * 11, y + height], 0.8, nickel);
	}
	m.post(0, 0, y + height, 3, 1, iron);
}

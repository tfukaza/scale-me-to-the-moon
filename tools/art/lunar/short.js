import { iron, nickel, pewter } from './mechanics.js';
export function shortCrane(m, pose) {
	const red = 0xc45640,
		wine = 0x733334;
	m.skid(wine);
	m.post(0, 0, 12, 26, 5, iron);
	m.ring(0, 0, 17, 24, 2, nickel);
	for (const s of [-1, 1]) {
		m.block(0, s * 14, 17, 32, 5, 18, red);
		for (const x of [-14, 14]) m.strut([x, s * 16, 17], [0, s * 16, 36], 2, pewter);
	}
	m.block(0, 0, 35, 50, 40, 4, iron);
	m.block(8, 0, 39, 30, 34, 24, red);
	for (let i = 0; i < 3; i++) {
		m.block(i * 9 - 2, 17, 49, 7, 1, 11, 0x244855);
		m.block(i * 9 - 2, 18, 55, 6, 1, 3, 0x78baba);
		m.block(23, i * 9 - 9, 49, 1, 7, 11, 0x254256);
		m.block(24, i * 9 - 9, 44, 1, 7, 2, wine);
	}
	m.block(8, 0, 63, 34, 38, 3, red);
	const h = 59 + pose * 0.62;
	for (const s of [-1, 1]) {
		const z = s * 6;
		for (const dy of [0, 7]) m.strut([-15, z, 44 + dy], [-67, z, h + dy], 2, red);
		for (let i = 0; i <= 6; i++)
			m.strut(
				[-15 - 8 * i, z, 44 + ((h - 44) * 8 * i) / 52 + (i % 2) * 7],
				[-23 - 8 * i, z, 44 + ((h - 44) * 8 * (i + 1)) / 52 + 7 - (i % 2) * 7],
				1.2,
				nickel,
			);
		m.strut([-15, z, 42], [-8, z, 80], 2, red);
		m.strut([-8, z, 80], [-65, z, h + 7], 1, iron);
		m.strut([-8, z, 80], [22, z, 66], 1, pewter);
		m.strut([-66, z, h + 3], [-66, z, 16], 1.8, iron);
		m.strut([-65, z + 1, h + 3], [-65, z + 1, 16], 0.8, 0x8de4df);
	}
	m.shaft(-66, 0, h + 3, 6, 17, wine);
	m.block(-66, 0, 13, 7, 17, 6, red);
}

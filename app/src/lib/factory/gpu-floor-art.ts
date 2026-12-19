import { drawDeskPlatform, serviceArt, serviceCell, crateStrip } from './desk-platform';
import { padFilm, padSteps } from './yard-atlas';
import { decodeArt } from './floor-renderer';
import { liftSheet } from './floor-sprite';
import { MeshSimple, Rectangle, Texture } from 'pixi.js';
import { dotStyles, type DotStyle } from './traffic-playback';
import type { Point } from '$lib/game/polyline';
import { mountingPlate, pixelPath } from './floor-material';
import { exhaustSheet, foundationSheet } from './floor-exhaust';
import { crateStamp } from './lunar-crates';
import { cableSheet, jacketSheet } from './ethernet-jack';
import { deckRepeatSheet, deckShadowSheet, deckTileSheet } from './deck-sprites';
import { handoffSheet, handoffStamp } from './floor-handoff';
import { footprintRadius, machineRadius } from './topology';
import { drawDeskVault, vaultArt, vaultCell, vaultFrames, type DeskVault } from './desk-postgres';
import { drawQueueRegister } from '../pallet/vault';

function surface(width: number, height: number) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

function texture(image: HTMLCanvasElement | HTMLImageElement) {
	const tex = Texture.from(image, true);
	tex.source.scaleMode = 'nearest';
	return tex;
}

// The baked repeat starts on the same top vertex as the Canvas tiles.
// Unwrap each visible retaining wall along its own slope for the deck mesh.
export function materialTextures(sheet: HTMLImageElement, repeat: HTMLImageElement) {
	const top = texture(repeat);
	const borders = [false, true].map((east) => {
		const strip = surface(24, 14);
		const wall = strip.getContext('2d')!;
		const left = east ? 3 * 160 + 80 : 4 * 160 + 56;
		for (let x = 0; x < 24; x++) {
			const y = Math.round(((east ? 23 - x : x) + 0.5) * 14 / 24);
			wall.drawImage(sheet, left + x, 110 + y, 1, 14, x, 0, 1, 14);
		}
		return texture(strip);
	});
	for (const t of [top, ...borders]) t.source.addressMode = 'repeat';
	return { top, borders };
}

export function materialFace(tex: Texture, pts: readonly Point[], uv: number[]) {
	const mesh = new MeshSimple({
		texture: tex,
		vertices: new Float32Array(pts.flatMap((p) => [p.x, p.y])),
		uvs: new Float32Array(uv),
		indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
	});
	mesh.autoUpdate = false;
	mesh.geometry.batchMode = 'no-batch';
	return mesh;
}

// Pack decoded art and small generated stamps together so depth-sorted machines still batch.
export function floorAtlas(images: Map<string, HTMLImageElement>) {
	const stamps = new Map<string, HTMLImageElement | HTMLCanvasElement>(images);
	for (const key of images.keys()) if (key.includes('/motion/') || key.includes('/life/') || key.startsWith('/lunar/')) stamps.delete(key);
	for (const key of [deckRepeatSheet, deckTileSheet, cableSheet, handoffSheet, liftSheet, vaultArt, ...serviceArt]) stamps.delete(key);
	for (const style of dotStyles) {
		stamps.set(style, crateStamp(images.get(crateStrip)!, style));
		stamps.set('handoff' + style, handoffStamp(images.get(handoffSheet)!, style));
	}
	for (const radius of [machineRadius, footprintRadius('app'), footprintRadius('client')]) {
		const stamp = mountingPlate(radius);
		const outline = surface(stamp.canvas.width + 8, stamp.canvas.height + 8);
		const ctx = outline.getContext('2d')!;
		ctx.translate(4 - stamp.left, 4 - stamp.top);
		for (const edge of stamp.edges) {
			ctx.globalAlpha = 0.22;
			pixelPath(ctx, edge, '#ffffff', 7);
			ctx.globalAlpha = 1;
			pixelPath(ctx, edge, '#ffffff', 2);
		}
		stamps.set('outline' + radius, outline);
	}
	let x = 1,
		y = 1,
		rowHeight = 0;
	const frames = new Map<string, Rectangle>();
	for (const [key, img] of [...stamps].sort((a, b) => b[1].height - a[1].height)) {
		if (x + img.width + 1 > 1024) {
			x = 1;
			y += rowHeight + 2;
			rowHeight = 0;
		}
		frames.set(key, new Rectangle(x, y, img.width, img.height));
		x += img.width + 2;
		rowHeight = Math.max(rowHeight, img.height);
	}
	const sheet = surface(1024, y + rowHeight + 1),
		ctx = sheet.getContext('2d')!;
	ctx.imageSmoothingEnabled = false;
	for (const [key, img] of stamps) {
		const rect = frames.get(key)!;
		ctx.drawImage(img, rect.x, rect.y);
	}
	const smoke = frames.get(exhaustSheet)!;
	for (let i = 0; i < 32; i++)
		frames.set('smoke' + i, new Rectangle(smoke.x + (i % 8) * 64, smoke.y + Math.floor(i / 8) * 96, 64, 96));
	const pad = frames.get(foundationSheet)!;
	const build = frames.get(padFilm)!;
	for (let i = 0; i < padSteps; i++)
		frames.set('pad' + i, new Rectangle(build.x + (i % 4) * 160, build.y + Math.floor(i / 4) * 160, 160, 160));
	frames.set('plate', new Rectangle(pad.x, pad.y, 160, 160));
	frames.set('rail', new Rectangle(pad.x + 160, pad.y, 160, 160));
	const shadows = frames.get(deckShadowSheet)!;
	frames.set('contact', new Rectangle(shadows.x, shadows.y, 192, 128));
	frames.set('chassis', new Rectangle(shadows.x + 192, shadows.y, 192, 128));
	const base = texture(sheet);
	const textures = new Map(
		[...frames].map(([key, frame]) => [key, new Texture({ source: base.source, frame })]),
	);
	const handoffs = new Map<DotStyle, Texture[]>();
	for (const style of dotStyles) {
		const strip = frames.get('handoff' + style)!;
		handoffs.set(style, Array.from({ length: 24 }, (_, i) => new Texture({
			source: base.source,
			frame: new Rectangle(strip.x + i * 40, strip.y, 40, 40),
		})));
	}
	// One material per jacket. A fault changes the texture without
	// rebuilding the straight and curved sleeve geometry.
	const wires = new Map<string, Texture>();
	function wire(jacket: string) {
		const prior = wires.get(jacket);
		if (prior) return prior;
		const tex = texture(jacketSheet(images.get(cableSheet)!, jacket));
		wires.set(jacket, tex);
		return tex;
	}
	// One request per registered model, even when multiple replicas appear together.
	// Previewing a placement starts the decode before the first construction frame.
	const requested = new Set<string>();
	let disposed = false;
	function prepare(url: string) {
		if (images.has(url) || requested.has(url)) return;
		requested.add(url);
		void decodeArt(url).then((image) => {
			if (!disposed) images.set(url, image);
		}).catch((error) => console.warn('Could not load lifecycle sprite', url, error));
	}

	// Motion and lifecycle strips upload separately, on first use.
	const animations = new Map<string, Texture[]>();
	const sources: Texture[] = [];
	// Crop the shared vault into GPU textures only as their poses occur.
	// The full source is wider than this floor's general-purpose atlas.
	const vaults = new Map<number, Texture>();
	const shutters = new Map<number, Texture>();
	const platforms = new Map<number, Texture>();
	function platform(stroke = 0, alarm = false) {
		const key = stroke * 2 + Number(alarm);
		const existing = platforms.get(key);
		if (existing) return existing;
		const cell = surface(serviceCell.width, serviceCell.height);
		drawDeskPlatform(cell.getContext('2d')!, images, serviceCell.x, serviceCell.y, stroke, alarm);
		const rendered = texture(cell);
		platforms.set(key, rendered);
		sources.push(rendered);
		return rendered;
	}
	function postgres(vault: DeskVault, stroke = 0, alarm = false) {
		const key = ((vault.replica ? 0 : vault.tier) * 2 + Number(alarm)) * vaultFrames + stroke;
		const existing = vaults.get(key);
		if (existing) return existing;
		const cell = surface(vaultCell.width, vaultCell.height);
		drawDeskVault(cell.getContext('2d')!, images.get(vaultArt)!, vault, vaultCell.x, vaultCell.y, stroke, alarm, null);
		const rendered = texture(cell);
		vaults.set(key, rendered);
		sources.push(rendered);
		return rendered;
	}
	function postgresShutters(frame: number) {
		const existing = shutters.get(frame);
		if (existing) return existing;
		const cell = surface(vaultCell.width, vaultCell.height);
		drawQueueRegister(cell.getContext('2d')!, images.get(vaultArt)!, vaultCell.x, vaultCell.y, frame);
		const rendered = texture(cell);
		shutters.set(frame, rendered);
		sources.push(rendered);
		return rendered;
	}
	function animation(url: string, index: number) {
		let poses = animations.get(url);
		if (!poses) {
			const image = images.get(url);
			if (!image) {
				prepare(url);
				return Texture.EMPTY;
			}
			const base = Texture.from(image, true);
			base.source.scaleMode = 'nearest';
			sources.push(base);
			const rows = url === liftSheet ? 10 : 3;
			const columns = url.includes('/life/') ? 7 : 6;
			const width = image.width / columns, height = image.height / rows;
			poses = Array.from({ length: rows * columns }, (_, i) => new Texture({
				source: base.source,
				frame: new Rectangle(i % columns * width, Math.floor(i / columns) * height, width, height),
			}));
			animations.set(url, poses);
		}
		return poses[index];
	}
	return {
		prepare,
		animation,
		postgres,
		postgresShutters,
		platform,
		wire,
		handoff: (style: DotStyle, frame: number) => handoffs.get(style)![frame],
		get: (key: string) => textures.get(key)!,
		destroy() {
			disposed = true;
			for (const strip of handoffs.values()) for (const pose of strip) pose.destroy();
			for (const poses of animations.values()) for (const pose of poses) pose.destroy();
			for (const source of sources) source.destroy(true);
			for (const t of wires.values()) t.destroy(true);
			for (const t of textures.values()) t.destroy();
			base.destroy(true);
		},
	};
}

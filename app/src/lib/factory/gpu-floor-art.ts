import { MeshSimple, Rectangle, Texture } from 'pixi.js';
import { packetStamp } from './visible-traffic';
import type { Point } from '$lib/game/polyline';
import { drawDeck, mountingPlate, pixelPath, rim } from './floor-material';
import { project } from './isometric';
import { footprintRadius, machineRadius } from './topology';

function surface(width: number, height: number) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return canvas;
}

function texture(canvas: HTMLCanvasElement) {
	const tex = Texture.from(canvas, true);
	tex.source.scaleMode = 'nearest';
	tex.source.autoGenerateMipmaps = true;
	tex.source.minFilter = 'linear';
	tex.source.mipmapFilter = 'linear';
	return tex;
}

// A diamond of any size uses one repeating sample of the original pixel material.
export function materialTextures() {
	const tile = surface(240, 140),
		ctx = tile.getContext('2d')!;
	const p = project({ x: 480, y: 480 });
	ctx.translate(-p.x, -p.y);
	drawDeck(
		ctx,
		{ x: 0, y: 0, width: 1536, height: 1536, base: 1536 },
		{ left: p.x, top: p.y, width: tile.width, height: tile.height },
	);
	const top = texture(tile);
	const borders = [false, true].map((dark) => {
		const strip = surface(45, 24);
		rim(strip.getContext('2d')!, { x: 0, y: 0 }, { x: 45, y: 0 }, dark, {
			left: 0,
			top: 0,
			width: 45,
			height: 24,
		});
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
	for (const key of images.keys()) if (key.includes('/motion/')) stamps.delete(key);
	for (const radius of [machineRadius, footprintRadius('client')]) {
		const stamp = mountingPlate(radius);
		stamps.set('plate' + radius, stamp.canvas);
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
	for (const [key, img] of stamps) {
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
	for (const [key, img] of stamps) {
		const rect = frames.get(key)!;
		ctx.drawImage(img, rect.x, rect.y);
	}
	const smoke = frames.get('/machines/overload.png')!;
	for (let i = 0; i < 6; i++)
		frames.set('smoke' + i, new Rectangle(smoke.x + i * 48, smoke.y, 48, 56));
	const base = texture(sheet);
	const textures = new Map(
		[...frames].map(([key, frame]) => [key, new Texture({ source: base.source, frame })]),
	);
	// Traffic stamps keep hard edges even when minified in the overview.
	const request = Texture.from(packetStamp(false), true);
	const reply = Texture.from(packetStamp(true), true);
	request.source.scaleMode = reply.source.scaleMode = 'nearest';
	textures.set('request', request);
	textures.set('reply', reply);
	// Keep each six-column sheet on its own texture and upload it on first use.
	const animations = new Map<string, Texture[]>();
	const sources: Texture[] = [];
	function animation(url: string, index: number) {
		let poses = animations.get(url);
		if (!poses) {
			const image = images.get(url)!;
			const base = Texture.from(image, true);
			base.source.scaleMode = 'nearest';
			sources.push(base);
			const width = image.width / 6, height = image.height / 3;
			poses = Array.from({ length: 18 }, (_, i) => new Texture({
				source: base.source,
				frame: new Rectangle(i % 6 * width, Math.floor(i / 6) * height, width, height),
			}));
			animations.set(url, poses);
		}
		return poses[index];
	}
	return {
		animation,
		get: (key: string) => textures.get(key)!,
		destroy() {
			for (const poses of animations.values()) for (const pose of poses) pose.destroy();
			for (const source of sources) source.destroy(true);
			for (const t of textures.values()) t.destroy(t === request || t === reply);
			base.destroy(true);
		},
	};
}

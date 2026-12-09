<script lang="ts">
	import { machineArt } from './topology';
	import { onMount } from 'svelte';
	import { MousePointer2, Cable, Hand, Minus, Plus, Scan, X } from 'lucide-svelte';
	import { computeSimplePath, interpolatePolyline } from '$lib/game/polyline';
	import type { Board, Kind, Machine } from './topology';
	import { machines } from './topology';
	interface MapSimulation {
		trial: boolean;
		flow: ReadonlySet<string>;
		queue(node: Machine): number;
		condition(id: string): string;
	}
	let {
		board,
		sim,
		revision,
		downLink = null,
		paused,
		placing,
		editable,
		inspect,
		put,
		connect,
		move,
		cancel,
	}: {
		board: Board;
		sim: MapSimulation;
		revision: number;
		downLink?: string | null;
		paused: boolean;
		placing: Kind | null;
		editable: boolean;
		inspect: (n: Machine) => void;
		put: (x: number, y: number) => void;
		connect: (a: string, b: string) => void;
		move: (id: string, x: number, y: number) => void;
		cancel: () => void;
	} = $props();
	let view: HTMLDivElement, world: HTMLDivElement, layer: HTMLDivElement;
	let zoom = $state(1),
		fit = $state(1),
		panX = $state(0),
		panY = $state(0),
		tool = $state<'select' | 'wire' | 'pan'>('select'),
		origin = $state('');
	let useFallback = $state(true),
		portrait = $state(false);
	const worldWidth = $derived(portrait ? 540 : 1000),
		worldHeight = $derived(portrait ? 610 : 355);
	function pos(n: Machine) {
		return portrait ? { x: (355 - n.y) * 1.24 + 57, y: n.x * 0.56 + 40 } : { x: n.x, y: n.y };
	}

	let drag: { id?: string; px: number; py: number; x: number; y: number; moved: boolean } | null =
		null;
	let suppress = false;
	const getPoint = (e: PointerEvent | MouseEvent) => {
		const r = world.getBoundingClientRect();
		const x = (e.clientX - r.left) / (fit * zoom),
			y = (e.clientY - r.top) / (fit * zoom);
		return portrait ? { x: (y - 40) / 0.56, y: 355 - (x - 57) / 1.24 } : { x, y };
	};
	function reset() {
		zoom = 1;
		panX = panY = 0;
	}
	function choose(t: typeof tool) {
		cancel();
		tool = t;
		origin = '';
	}
	function down(e: PointerEvent, n?: Machine) {
		if (placing || tool === 'wire') return;
		if (n && (tool !== 'select' || !editable)) return;
		if (!n && tool !== 'pan') return;
		drag = {
			id: n?.id,
			px: e.clientX,
			py: e.clientY,
			x: n ? n.x : panX,
			y: n ? n.y : panY,
			moved: false,
		};
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}
	function moving(e: PointerEvent) {
		if (!drag) return;
		const dx = e.clientX - drag.px,
			dy = e.clientY - drag.py;
		if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
		if (!drag.moved) return;
		if (drag.id)
			move(
				drag.id,
				Math.max(60, Math.min(940, drag.x + (portrait ? dy / 0.56 : dx) / (fit * zoom))),
				Math.max(59, Math.min(302, drag.y + (portrait ? -dx / 1.24 : dy) / (fit * zoom))),
			);
		else {
			panX = drag.x + dx;
			panY = drag.y + dy;
		}
	}
	function up() {
		suppress = !!drag?.moved;
		drag = null;
	}
	function nodeClick(e: MouseEvent, n: Machine) {
		e.stopPropagation();
		if (suppress) {
			suppress = false;
			return;
		}
		if (placing) {
			put(n.x + 55, n.y + 42);
			return;
		}
		if (tool === 'wire' && editable) {
			if (!origin) origin = n.id;
			else {
				connect(origin, n.id);
				origin = '';
			}
			return;
		}
		if (tool !== 'pan') inspect(n);
	}
	function backdrop(e: MouseEvent) {
		if (placing && editable) {
			const p = e.detail === 0 ? { x: 480, y: 185 } : getPoint(e);
			put(Math.max(60, Math.min(940, p.x)), Math.max(59, Math.min(302, p.y)));
		}
	}
	function status(n: Machine, _revision: number) {
		if (sim.condition(n.id)) return sim.condition(n.id);
		return sim.queue(n) > 4 ? 'Queued · ' + sim.queue(n) : 'Online';
	}
	function points(a: Machine, b: Machine) {
		const src = pos(a),
			dst = pos(b);
		return portrait
			? computeSimplePath(
					{ x: src.x, y: src.y + 10 },
					'bottom',
					{ x: dst.x, y: dst.y - 52 },
					'top',
					10,
				)
			: computeSimplePath(
					{ x: src.x + 30, y: src.y + 9 },
					'right',
					{ x: dst.x - 30, y: dst.y + 9 },
					'left',
					15,
				);
	}
	const routes = $derived.by(() => {
		revision;
		return board.links.flatMap(([from, to]) => {
			const a = board.nodes.find((n) => n.id === from),
				b = board.nodes.find((n) => n.id === to);
			return a && b
				? [{ id: from + '>' + to, down: downLink === from + '>' + to, pts: points(a, b) }]
				: [];
		});
	});
	onMount(() => {
		const obs = new ResizeObserver(() => {
			portrait = view.clientWidth < 560;
			fit = Math.min(view.clientWidth / worldWidth, (view.clientHeight - 38) / worldHeight);
		});
		obs.observe(view);
		let dead = false,
			clean = () => {};
		async function start() {
			const { Application, Graphics, Sprite, Assets } = await import('pixi.js');
			if (dead) return;
			const app = new Application();
			try {
				await app.init({
					width: 1000,
					height: 610,
					backgroundAlpha: 0,
					antialias: false,
					resolution: 1,
					preference: 'webgl',
				});
			} catch {
				return;
			}
			if (dead) {
				app.destroy(true);
				return;
			}
			const textures = await Promise.all(
				(Object.keys(machines) as Kind[]).map(
					async (k) => [k, await Assets.load('/machines/' + machineArt(k) + '.png')] as const,
				),
			);
			if (dead) {
				app.destroy(true);
				return;
			}
			const atlas = new Map(textures);
			const g = new Graphics();
			app.stage.addChild(g);
			const sprites = new Map<string, InstanceType<typeof Sprite>>();
			layer.appendChild(app.canvas);
			useFallback = false;
			let phase = 0;
			app.ticker.maxFPS = 30;
			app.ticker.add((ticker) => {
				if (!paused) phase += ticker.deltaMS * 0.00026;
				g.clear();
				for (const r of routes) {
					for (const [color, width] of [
						[0x131b20, 9],
						[r.down ? 0xe48076 : 0x798783, 5],
						[r.down ? 0x693d39 : 0x364747, 3],
					]) {
						g.moveTo(r.pts[0].x, r.pts[0].y);
						for (const p of r.pts.slice(1)) g.lineTo(p.x, p.y);
						g.stroke({ color, width, join: 'round' });
					}
					if (!r.down && sim.flow.has(r.id))
						for (let j = 0; j < 3; j++) {
							const p = interpolatePolyline(r.pts, (phase + j / 3) % 1);
							g.roundRect(p.x - 3, p.y - 2.5, 7, 5, 1).fill(j === 1 ? 0xf3b36a : 0xb1d5a5);
						}
				}
				for (const n of board.nodes) {
					let s = sprites.get(n.id);
					if (!s) {
						s = new Sprite(atlas.get(n.kind));
						s.texture.source.scaleMode = 'nearest';
						s.anchor.set(0.5, 0.76);
						s.scale.set(1.18);
						app.stage.addChild(s);
						sprites.set(n.id, s);
					}
					const point = pos(n);
					s.position.set(point.x, point.y + 5);
				}
				for (const [id, s] of sprites)
					if (!board.nodes.some((n) => n.id === id)) {
						s.destroy();
						sprites.delete(id);
					}
			});
			clean = () => app.destroy(true, { children: true });
		}
		start().catch(() => {
			useFallback = true;
		});
		return () => {
			dead = true;
			clean();
			obs.disconnect();
		};
	});
</script>

<svelte:window
	onpointermove={moving}
	onpointerup={up}
	onpointercancel={up}
	onkeydown={(e) => {
		if (e.key === 'Escape' && tool === 'wire') choose('select');
	}}
/>
<div
	class="viewport"
	class:pan={tool === 'pan'}
	class:placing={placing || tool === 'wire'}
	bind:this={view}
	role="region"
	aria-label="Network construction canvas"
>
	<button
		class="surface"
		aria-label={placing ? 'Place ' + machines[placing].name : 'Canvas background'}
		onpointerdown={(e) => down(e)}
		onclick={backdrop}
	></button>
	<div class="map-id"><i></i> {sim.trial ? 'TRIAL NETWORK' : 'LIVE NETWORK'}</div>
	<div
		class="world"
		class:portrait
		style:width={worldWidth + 'px'}
		style:height={worldHeight + 'px'}
		bind:this={world}
		style:transform={'translate(calc(-50% + ' +
			panX +
			'px),calc(-50% + ' +
			panY +
			'px)) scale(' +
			fit * zoom +
			')'}
	>
		<div bind:this={layer} class="layer"></div>
		{#if useFallback}<svg
				class="fallback"
				viewBox={'0 0 ' + worldWidth + ' ' + worldHeight}
				aria-hidden="true"
			>
				{#each routes as r}<polyline
						points={r.pts.map((p) => p.x + ',' + p.y).join(' ')}
						fill="none"
						stroke={r.down ? '#ed8a77' : '#657770'}
						stroke-dasharray={r.down ? '7 4' : undefined}
						stroke-width="5"
					/>{#if !r.down && sim.flow.has(r.id)}<polyline
							class:running={!paused}
							class="packets"
							points={r.pts.map((p) => p.x + ',' + p.y).join(' ')}
							fill="none"
							stroke="#ccdb9d"
							stroke-width="4"
							stroke-dasharray="6 67"
						/>{/if}{/each}
			</svg>{/if}
		{#each routes.filter((r) => r.down) as r}{@const mid = interpolatePolyline(r.pts, 0.5)}
			<span
				class="broken-link"
				style:left={mid.x + 'px'}
				style:top={mid.y + 'px'}
				aria-label="Failed network link"
			>
				×
			</span>
		{/each}
		{#each board.nodes as n (n.id)}
			<button
				class="machine"
				class:source={origin === n.id}
				style:left={pos(n).x + 'px'}
				style:top={pos(n).y + 'px'}
				aria-label={'Inspect ' + n.label}
				onpointerdown={(e) => {
					e.stopPropagation();
					down(e, n);
				}}
				onclick={(e) => nodeClick(e, n)}
			>
				{#if useFallback}<img src={'/machines/' + machineArt(n.kind) + '.png'} alt="" />{/if}
				<span class="node-label">{n.label}</span><span
					class:warn={status(n, revision) !== 'Online'}
					class="online"
				>
					<i></i>{status(n, revision)}
				</span>
			</button>
		{/each}
	</div>
	{#if placing || tool === 'wire'}<div class="placement" role="status">
			{placing
				? 'Click the canvas to place ' + machines[placing].name
				: origin
					? 'Select destination'
					: 'Select connection source'}
			<button
				aria-label="Cancel tool"
				onclick={(e) => {
					e.stopPropagation();
					choose('select');
				}}
			>
				<X size={13} />
			</button>
		</div>{/if}
	<div class="maptools" role="group" aria-label="Canvas tools">
		<button
			title="Select or move"
			aria-label="Select or move"
			class:chosen={tool === 'select' && !placing}
			onclick={() => choose('select')}
		>
			<MousePointer2 size={16} />
		</button>
		<button
			title="Pan"
			aria-label="Pan"
			class:chosen={tool === 'pan' && !placing}
			onclick={() => choose('pan')}
		>
			<Hand size={16} />
		</button>
		<button
			title="Connect machines"
			aria-label="Connect machines"
			class:chosen={tool === 'wire' && !placing}
			disabled={!editable}
			onclick={() => choose('wire')}
		>
			<Cable size={16} />
		</button>
	</div>
	<div class="zoomtools" role="group" aria-label="Zoom controls">
		<button
			aria-label="Zoom out"
			disabled={zoom <= 0.65}
			onclick={() => (zoom = Math.max(0.65, zoom - 0.15))}
		>
			<Minus size={14} />
		</button><span>{Math.round(zoom * 100)}%</span><button
			aria-label="Zoom in"
			disabled={zoom >= 1.9}
			onclick={() => (zoom = Math.min(1.9, zoom + 0.15))}
		>
			<Plus size={14} />
		</button><button class="fit" aria-label="Fit to view" onclick={reset}>
			<Scan size={14} />
		</button>
	</div>
</div>

<style>
	.broken-link {
		position: absolute;
		z-index: 1;
		transform: translate(-50%, -50%);
		display: grid;
		place-items: center;
		width: 19px;
		height: 19px;
		background: #5c302e;
		color: #ffd4bb;
		border: 2px solid #ee9885;
		border-radius: 50%;
		font: bold 17px/1 monospace;
		pointer-events: none;
	}
	.viewport {
		position: relative;
		isolation: isolate;
		overflow: hidden;
		flex: 1;
		min-height: 315px;
		background-color: #20272b;
		background-image: radial-gradient(circle, #424b4d 1px, transparent 1px);
		background-size: 16px 16px;
		touch-action: none;
	}
	.viewport:before {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		background: radial-gradient(ellipse at 55% 50%, #384d411c, transparent 70%);
	}
	.viewport.pan {
		cursor: grab;
	}
	.viewport.placing,
	.placing .machine {
		cursor: crosshair;
	}
	.surface {
		position: absolute;
		inset: 0;
		background: transparent;
		border: 0;
		cursor: inherit;
	}
	.world {
		pointer-events: none;
		position: absolute;
		width: 1000px;
		height: 355px;
		left: 50%;
		top: 51%;
		transform-origin: center;
	}
	.layer,
	.fallback {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
	.packets.running {
		animation: travel 2s linear infinite;
	}
	@keyframes travel {
		to {
			stroke-dashoffset: -73;
		}
	}
	.machine {
		pointer-events: auto;
		position: absolute;
		transform: translate(-50%, -71%);
		width: 133px;
		height: 116px;
		background: transparent;
		border: 1px solid transparent;
		color: #e2e8e6;
		border-radius: 5px;
		cursor: grab;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		flex-direction: column;
	}
	.machine:hover,
	.machine:focus-visible,
	.machine.source {
		border-color: #a4bca455;
		background: #b4c9a50b;
	}
	.machine img {
		position: absolute;
		width: 160.5px;
		height: 155.8px;
		left: 50%;
		bottom: 2px;
		transform: translateX(-50%);
		image-rendering: pixelated;
		pointer-events: none;
	}
	.node-label {
		position: absolute;
		top: calc(100% - 5px);
		background: #293235;
		border: 1px solid #465154;
		border-radius: 3px;
		font:
			600 12px Geist,
			Arial,
			sans-serif;
		letter-spacing: 0.1px;
		padding: 4px 8px;
		white-space: nowrap;
	}
	.online {
		position: absolute;
		top: calc(100% + 21px);
		font:
			10px 'Space Mono',
			monospace;
		color: #a1b3a8;
		display: flex;
		align-items: center;
		gap: 5px;
	}
	.online i,
	.map-id i {
		width: 5px;
		height: 5px;
		background: #94c995;
		border-radius: 50%;
	}
	.online.warn {
		color: #e9b17b;
	}
	.warn i {
		background: #e9b17b;
	}
	.map-id,
	.maptools,
	.zoomtools {
		position: absolute;
		display: flex;
		align-items: center;
		background: #252d30;
		border: 1px solid #455052;
		border-radius: 4px;
	}
	.map-id {
		top: 15px;
		left: 16px;
		font:
			9px 'Space Mono',
			monospace;
		color: #a7b6ad;
		padding: 5px 7px;
		gap: 6px;
		letter-spacing: 1px;
	}
	.maptools,
	.zoomtools {
		bottom: 14px;
		padding: 2px;
		gap: 1px;
	}
	.maptools {
		left: 15px;
	}
	.zoomtools {
		right: 15px;
	}
	.maptools button,
	.zoomtools button,
	.placement button {
		width: 29px;
		height: 27px;
		border: 0;
		background: none;
		color: #aeb8b7;
		display: grid;
		place-items: center;
		cursor: pointer;
		border-radius: 2px;
	}
	.maptools button.chosen {
		background: #455251;
		color: #f1f3e8;
	}
	.maptools button:hover,
	.zoomtools button:hover {
		background: #394245;
		color: white;
	}
	.zoomtools span {
		font:
			10px 'Space Mono',
			monospace;
		color: #d1d8d6;
	}
	.zoomtools .fit {
		border-left: 1px solid #434e50;
		border-radius: 0;
	}
	.placement {
		position: absolute;
		top: 12px;
		left: 50%;
		transform: translateX(-50%);
		font:
			12px Geist,
			Arial;
		background: #ecad70;
		color: #202527;
		padding: 4px 8px;
		display: flex;
		align-items: center;
		gap: 4px;
		border-radius: 4px;
		white-space: nowrap;
	}
	.placement button {
		color: #2c2c26;
	}
	@media (max-width: 660px) {
		.viewport {
			min-height: 435px;
		}
		.portrait .node-label {
			font-size: 16px;
		}
		.portrait .online {
			font-size: 12px;
			top: calc(100% + 25px);
		}
		.map-id {
			font-size: 8px;
		}
	}
</style>

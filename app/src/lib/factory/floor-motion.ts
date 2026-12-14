import type { Handoff } from './floor-handoff';
import { podHeight, podSpriteY } from './pod-art';
import { Exhaust, mountRise } from './floor-exhaust';
import type { FloorNode } from './floor-renderer';

interface PodPose {
	from: number;
	target: number;
	y: number;
	start: number;
}

export interface Pose {
	exhaust?: Exhaust;
	handoff?: Handoff;
	strokeStart?: number;
	strokeFrame: number;
	read?: boolean;
	pods?: Map<number, PodPose>;
	node: FloorNode;
	seen: number;
	seed: number;
	placed: number;
	frame: number;
	dx: number;
	dy: number;
}

// A stroke can outlast a short stay. Bound the visual advance to keep
// intermediate lift poses legible even at the fastest simulation setting.
export function motionStep(dt: number, speed: number) {
	return Math.min(dt * speed, 60);
}

const shudder = [0, -2, 2, -1, 1, 0, 0, 0, 0, 0, 0, 0];

type PaintChip = (x: number, y: number, size: number, color: number) => void;

/** Presentation time is independent of the simulation so construction works while paused. */
export class FloorMotion {
	readonly poses = new Map<string, Pose>();
	private bursts: { x: number; y: number; start: number; rubble: boolean }[] = [];
	private previous?: readonly FloorNode[];
	private generation = 0;
	private settling = false;
	private sweeping = false;
	private hasWarning = false;
	private lastStill?: boolean;
	get transitioning() { return this.settling || this.bursts.length > 0; }

	needsFrame(still: boolean, paused: boolean, animatePausedWarnings = false) {
		return this.lastStill !== still || this.transitioning || this.sweeping ||
			(!still && (!paused || (animatePausedWarnings && this.hasWarning)));
	}

	private restack(pose: Pose, now: number, animate: boolean) {
		const cluster = pose.node.cluster;
		if (cluster?.kind !== 'host') {
			pose.pods = undefined;
			return;
		}
		const poses = pose.pods ??= new Map();
		for (const id of poses.keys()) if (!cluster.pods.some(pod => pod.id === id)) poses.delete(id);
		let height = 0;
		for (const pod of cluster.pods) {
			const id = pod.id;
			const target = podSpriteY - height;
			height += podHeight(pod.phase);
			const position = poses.get(id);
			if (!position) {
				const from = animate ? target - 22 : target;
				poses.set(id, { from, target, y: from, start: now });
			} else if (target !== position.target) {
				position.from = position.y;
				position.target = target;
				position.start = now;
			}
		}
	}

	update(nodes: readonly FloorNode[], now: number, clock: number, still: boolean, warningClock = clock) {
		this.lastStill = still;
		if (nodes !== this.previous) {
			this.generation++;
			this.hasWarning = false;
			for (const node of nodes) {
				this.hasWarning ||= !!node.smoking || !!node.pressure;
				const existing = this.poses.get(node.id);
				if (existing) {
					if (!still && existing.node.cluster?.kind === 'socket' && node.cluster?.kind === 'host') {
						existing.placed = now;
						this.bursts.push({ x: node.x, y: node.y, start: now + 220, rubble: false });
					}
					existing.node = node;
					this.restack(existing, now, !still);
					existing.seen = this.generation;
					continue;
				}
				const drop = !!this.previous && !still;
				let seed = 0;
				for (const char of node.id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
				this.poses.set(node.id, { node, seen: this.generation, seed: seed % 2048,
					placed: drop ? now : -Infinity, frame: 0, strokeFrame: 0, dx: 0, dy: 0 });
				this.restack(this.poses.get(node.id)!, now, drop);
				if (drop) this.bursts.push({ x: node.x, y: node.y, start: now + 220, rubble: false });
			}
			for (const [id, pose] of this.poses) {
				if (pose.seen === this.generation) continue;
				if (!still) this.bursts.push({ x: pose.node.x, y: pose.node.y, start: now, rubble: true });
				this.poses.delete(id);
			}
			this.previous = nodes;
		}
		let kept = 0;
		for (const burst of this.bursts)
			if (!still && now - burst.start < 480) this.bursts[kept++] = burst;
		// Dust that just ended is still on the canvas. Ask for one more frame to clear it.
		this.sweeping = kept < this.bursts.length;
		this.bursts.length = kept;
		this.settling = false;
		for (const pose of this.poses.values()) {
			if (pose.pods) for (const position of pose.pods.values()) {
				if (position.from === position.target) continue;
				const age = now - position.start;
				if (still || age >= 340) {
					position.from = position.y = position.target;
				} else {
					this.settling = true;
					position.y = age < 240
						? position.from + (position.target - position.from) * (age / 240) ** 2
						: position.target - 2 * Math.sin(Math.PI * (age - 240) / 100);
				}
			}
			const warning = !!(pose.node.smoking || pose.node.pressure);
			const t = (warning ? warningClock : clock) + pose.seed;
			const age = now - pose.placed;
			const active = pose.node.active || warning;
			// Finish a started stroke even if its triggering packet has already left.
			// Pressure swaps the row in place, preserving contact with a carried load.
			const interval = pose.node.sprite.lift && !(warning && warningClock !== clock) ? 160 : 85;
			const period = interval * 6;
			if (pose.strokeStart !== undefined && (clock < pose.strokeStart || clock - pose.strokeStart >= period))
				pose.strokeStart = undefined;
			if (active && pose.strokeStart === undefined) pose.strokeStart = clock;
			const busy = active || (!still && pose.strokeStart !== undefined);
			const state = warning ? 2 : busy ? 1 : 0;
			const elapsed = Math.max(0, (warning ? warningClock : clock) - (pose.strokeStart ?? 0));
			const phase = busy ? Math.floor(elapsed / interval) : Math.floor(t / 390);
			pose.strokeFrame = still ? 12 : Math.floor(elapsed * 4 / interval) % 24;
			pose.frame = state * 6 + (still ? (state === 1 ? 3 : 0) : Math.max(0, phase) % 6);
			pose.dx = warning && !still ? shudder[Math.floor(t / 50) % shudder.length] : 0;
			if (pose.node.pressure === 'strained') pose.dx = Math.sign(pose.dx);
			if (pose.node.pressure === 'critical') pose.dx *= 2;
			if (still) pose.dy = 0;
			else if (age < 220) pose.dy = Math.round(-46 * (1 - (age / 220) ** 2));
			else if (age < 340) pose.dy = -Math.round(4 * Math.sin(Math.PI * (age - 220) / 120));
			else pose.dy = 0;
			if (warning) pose.exhaust ??= new Exhaust();
			if (pose.exhaust) {
				const n = pose.node;
				pose.exhaust.update(n, pose.frame, Math.round(n.x) + pose.dx,
					Math.round(n.y + pose.dy) - mountRise, t, still);
			}
		}
	}

	paint(now: number, chip: PaintChip) {
		for (const burst of this.bursts) {
			const t = (now - burst.start) / 480;
			if (t < 0 || t >= 1) continue;
			for (let i = 0; i < 10; i++) {
				const side = i % 2 ? 1 : -1;
				const spread = 9 + 5 * (i >> 1);
				const x = burst.x + side * (8 + spread * t);
				const y = burst.y - (burst.rubble ? (i % 4) * 9 * (1 - t) : 0)
					- spread * t * (1 - t) + (i % 3) * 2;
				chip(Math.round(x), Math.round(y), Math.ceil((burst.rubble ? 8 : 6) * (1 - t)),
					burst.rubble && i % 3 ? 0x516569 : i % 2 ? 0xb2bab0 : 0x849792);
			}
		}
	}
}

import { padSteps } from './yard-atlas';
import type { Handoff } from './floor-handoff';
import { podHeight, podSpriteY, podInset, podSpriteX } from './pod-art';
import { Exhaust, mountRise } from './floor-exhaust';
import type { FloorNode } from './floor-renderer';
import { elapsedFrames } from '../ui/animation-frames';
import { liftFrames, workFrames, machineColumn } from './machine-cycle';

interface PodPose {
	manual: boolean;
	life: number;
	placed: number;
	model: string;
	from: number;
	target: number;
	y: number;
	start: number;
}

export interface Pose {
	pad: number;
	padAt: number;
	manual: boolean;
	life: number;
	modules: number[];
	installed: number[];
	tierY: number;
	tierClip: number;
	shift?: { at: number; delta: number };
	exhaust?: Exhaust;
	handoff?: Handoff;
	strokeStart?: number;
	sentAt?: number;
	returnedAt?: number;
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
	readonly removed: {
		pad?: number;
		model: string;
		x: number;
		y: number;
		z: number;
		life: number;
		at: number;
		duration: number;
		manual: boolean;
	}[] = [];
	private editing = true;
	private clock = 0;
	private retire(n: FloorNode, at: number, model = n.sprite.model, x = 0, y = -n.sprite.rise, duration = 550) {
		if (this.removed.length >= 256) this.removed.shift();
		this.removed.push({
			model,
			x: Math.round(n.x) - 68 + x,
			y: Math.round(n.y) - mountRise - 100 + y,
			z: n.y,
			life: 12,
			at: this.editing ? at : this.clock,
			manual: this.editing,
			duration,
		});
	}
	private attachments(p: Pose, n: FloorNode, now: number, animate: boolean) {
		const count = n.modules?.length ?? 0;
		if (animate)
			for (let i = count; i < p.installed.length; i++) this.retire(n, now, 'sqlite', 31, 16 - i * 28, 350);
		while (p.installed.length < count) p.installed.push(animate ? now : -Infinity);
		p.installed.length = p.modules.length = count;
	}
	readonly poses = new Map<string, Pose>();
	private bursts: { x: number; y: number; start: number; rubble: boolean }[] = [];
	private previous?: readonly FloorNode[];
	private generation = 0;
	private settling = false;
	private sweeping = false;
	private hasWarning = false;
	private lastStill?: boolean;
	get transitioning() {
		return this.settling || this.bursts.length > 0;
	}

	needsFrame(still: boolean, paused: boolean, animatePausedWarnings = false) {
		return (
			this.lastStill !== still ||
			this.transitioning ||
			this.sweeping ||
			(!still && (!paused || (animatePausedWarnings && this.hasWarning)))
		);
	}

	private restack(pose: Pose, now: number, animate: boolean) {
		const cluster = pose.node.cluster;
		if (cluster?.kind !== 'host') {
			if (animate && pose.pods)
				for (const v of pose.pods.values())
					this.retire(pose.node, now, v.model, podSpriteX, podInset + Math.round(v.y), 350);
			pose.pods = undefined;
			return;
		}
		const poses = (pose.pods ??= new Map());
		for (const id of poses.keys())
			if (!cluster.pods.some((pod) => pod.id === id)) {
				const v = poses.get(id)!;
				if (animate) this.retire(pose.node, now, v.model, podSpriteX, podInset + Math.round(v.y), 350);
				poses.delete(id);
			}
		let height = 0;
		for (const pod of cluster.pods) {
			const id = pod.id;
			const target = podSpriteY - height;
			height += podHeight(pod.phase);
			const position = poses.get(id);
			if (!position) {
				const from = animate ? target - 4 : target;
				poses.set(id, {
					from,
					target,
					y: from,
					start: now,
					life: -1,
					placed: animate ? (this.editing ? now : this.clock) : -Infinity,
					manual: this.editing,
					model: 'pod-' + pod.workload + '-ready',
				});
			} else if (target !== position.target) {
				position.from = position.y;
				position.target = target;
				position.start = now;
			}
		}
	}

	update(
		nodes: readonly FloorNode[],
		now: number,
		clock: number,
		still: boolean,
		warningClock = clock,
		editing = true,
	) {
		this.clock = clock;
		this.editing = editing;
		this.lastStill = still;
		if (nodes !== this.previous) {
			this.generation++;
			this.hasWarning = false;
			for (const node of nodes) {
				this.hasWarning ||= !!node.smoking || !!node.pressure;
				const existing = this.poses.get(node.id);
				if (existing) {
					if (!still && existing.node.cluster?.kind === 'socket' && node.cluster?.kind === 'host') {
						existing.padAt = -Infinity;
						existing.placed = editing ? now : clock;
						existing.manual = editing;
						this.bursts.push({ x: node.x, y: node.y, start: now + 310, rubble: false });
					}
					if (!still && existing.node.cluster?.kind === 'host' && node.cluster?.kind === 'socket')
						this.retire(existing.node, now);
					if (!still && node.sprite.rise !== existing.node.sprite.rise)
						existing.shift = { at: now, delta: node.sprite.rise - existing.node.sprite.rise };
					this.attachments(existing, node, now, !still);
					existing.node = node;
					this.restack(existing, now, !still);
					existing.seen = this.generation;
					continue;
				}
				const drop = !!this.previous && !still;
				if (drop) {
					let kept = 0;
					for (const v of this.removed)
						if (v.z !== node.y || v.x !== Math.round(node.x) - 68) this.removed[kept++] = v;
					this.removed.length = kept;
				}
				let seed = 0;
				for (const char of node.id) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
				this.poses.set(node.id, {
					node,
					seen: this.generation,
					seed: seed % 2048,
					pad: -1,
					padAt: drop ? (editing ? now : clock) : -Infinity,
					life: -1,
					tierY: 0,
					tierClip: 0,
					modules: [],
					installed: [],
					placed: drop ? (editing ? now : clock) : -Infinity,
					manual: editing,
					frame: 0,
					strokeFrame: 0,
					dx: 0,
					dy: 0,
				});
				this.attachments(this.poses.get(node.id)!, node, now, drop);
				this.restack(this.poses.get(node.id)!, now, drop);
				if (drop) this.bursts.push({ x: node.x, y: node.y, start: now + 310, rubble: false });
			}
			for (const [id, pose] of this.poses) {
				if (pose.seen === this.generation) continue;
				if (!still) this.bursts.push({ x: pose.node.x, y: pose.node.y, start: now + 210, rubble: true });
				if (!still) {
					this.retire(pose.node, now);
					this.removed[this.removed.length - 1].pad = padSteps;
					this.attachments(pose, { ...pose.node, modules: undefined }, now, true);
					for (const v of pose.pods?.values() ?? [])
						this.retire(pose.node, now, v.model, podSpriteX, podInset + Math.round(v.y), 350);
				}
				this.poses.delete(id);
			}
			this.previous = nodes;
		}
		let kept = 0;
		for (const burst of this.bursts)
			if (!still && now - burst.start < (burst.rubble ? 330 : 480)) this.bursts[kept++] = burst;
		// Dust that just ended is still on the canvas. Ask for one more frame to clear it.
		this.sweeping = kept < this.bursts.length;
		this.bursts.length = kept;
		this.settling = false;
		let retained = 0;
		for (const part of this.removed) {
			const age = (part.manual ? now : clock) - part.at;
			if (still || age >= part.duration) continue;
			if (part.pad !== undefined) part.pad = Math.min(padSteps, Math.floor((part.duration - age) / 32));
			part.life = 12 + Math.floor((9 * age) / part.duration);
			this.removed[retained++] = part;
		}
		this.sweeping ||= retained < this.removed.length;
		this.removed.length = retained;
		this.settling = retained > 0 && (!editing || this.removed.some((v) => v.manual));
		for (const pose of this.poses.values()) {
			if (pose.pods)
				for (const position of pose.pods.values()) {
					position.life = this.build(
						(position.manual ? now : clock) - position.placed,
						500,
						still,
						position.manual,
					);
					if (position.from === position.target) continue;
					const age = now - position.start;
					if (still || age >= 340) {
						position.from = position.y = position.target;
					} else {
						this.settling = true;
						position.y =
							age < 240
								? position.from + (position.target - position.from) * (age / 240) ** 2
								: position.target - 2 * Math.sin((Math.PI * (age - 240)) / 100);
					}
				}
			const warning = !!(pose.node.smoking || pose.node.pressure);
			const t = (warning ? warningClock : clock) + pose.seed;
			const age = (pose.manual ? now : clock) - pose.placed;
			// Title foundations lead the chassis. A replacement on a reserved
			// socket, a pod restart and a tier change all keep the existing pad.
			const padAge = pose.node.introAt === undefined
				? (pose.manual ? now : clock) - pose.padAt
				: clock - pose.node.introAt + 256;
			pose.pad = still || padAge >= 256 ? padSteps : Math.max(-1, Math.floor(padAge / 32));
			const active = pose.node.active || warning;
			// Finish a started stroke even if its triggering packet has already left.
			// Pressure swaps the row in place, preserving contact with a carried load.
			const lift = pose.node.sprite.lift && !(warning && warningClock !== clock);
			const period = lift ? liftFrames : workFrames;
			if (pose.strokeStart !== undefined && (clock < pose.strokeStart || elapsedFrames(clock - pose.strokeStart) >= period))
				pose.strokeStart = undefined;
			if (active && pose.strokeStart === undefined) pose.strokeStart = clock;
			const busy = active || (!still && pose.strokeStart !== undefined);
			const state = warning ? 2 : busy ? 1 : 0;
			const elapsed = Math.max(0, (warning ? warningClock : clock) - (pose.strokeStart ?? 0));
			pose.strokeFrame = still ? 12 : elapsedFrames(elapsed) % liftFrames;
			const phase = busy && lift ? Math.floor(pose.strokeFrame / 4) : machineColumn(busy ? elapsed : t, busy);
			pose.frame = state * 6 + (still ? (state === 1 ? 3 : 0) : phase);
			pose.dx = warning && !still ? shudder[Math.floor(t / 50) % shudder.length] : 0;
			if (pose.node.pressure === 'strained') pose.dx = Math.sign(pose.dx);
			if (pose.node.pressure === 'critical') pose.dx *= 2;
			pose.dy = 0;
			pose.life = this.build(
				pose.node.introAt === undefined ? age : clock - pose.node.introAt,
				800,
				still,
				pose.manual,
			);
			for (let i = 0; i < pose.modules.length; i++)
				pose.modules[i] = this.build(now - pose.installed[i], 500, still);
			const shift = pose.shift;
			if (shift && (still || now - shift.at >= 450)) pose.shift = undefined;
			pose.tierY = pose.shift ? Math.round(pose.shift.delta * (1 - (now - pose.shift.at) / 450) ** 2) : 0;
			pose.tierClip = Math.max(0, pose.tierY);
			this.settling ||= !!pose.shift;
			if (warning) pose.exhaust ??= new Exhaust();
			if (pose.exhaust) {
				const n = pose.node;
				pose.exhaust.update(
					n,
					pose.frame,
					Math.round(n.x) + pose.dx,
					Math.round(n.y + pose.dy) - mountRise,
					t,
					still,
				);
			}
		}
	}

	private build(age: number, duration: number, still: boolean, manual = true) {
		if (still || age >= duration) return -1;
		this.settling ||= manual || !this.editing;
		return age < 0 ? -2 : Math.floor((age * 12) / duration);
	}
	paint(now: number, chip: PaintChip) {
		for (const burst of this.bursts) {
			const t = (now - burst.start) / (burst.rubble ? 330 : 480);
			if (t < 0 || t >= 1) continue;
			for (let i = 0; i < 10; i++) {
				const side = i % 2 ? 1 : -1;
				const spread = 9 + 5 * (i >> 1);
				const x = burst.x + side * (8 + spread * t);
				const y = burst.y - (burst.rubble ? (i % 4) * 9 * (1 - t) : 0) - spread * t * (1 - t) + (i % 3) * 2;
				chip(
					Math.round(x),
					Math.round(y),
					Math.ceil((burst.rubble ? 8 : 6) * (1 - t)),
					burst.rubble && i % 3 ? 0x516569 : i % 2 ? 0xb2bab0 : 0x849792,
				);
			}
		}
	}
}

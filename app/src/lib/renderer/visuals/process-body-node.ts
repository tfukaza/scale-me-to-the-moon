import { Graphics, Text, TextStyle } from 'pixi.js';
import { NodeVisual } from './node-visual';
import { NodePort } from './node-port';
import { LandmarkNodeVisual, pulseAlphaFor } from './landmark-node';
import { CORNER_RADIUS } from './visual-rules';
import type { PerimeterSide } from '../framework/perimeter';
import type { ProcessNodeDef } from '../process-renderer-types';

/**
 * Framework visual for every "body" process-graph node — trigger,
 * splitter, constructor, send, event, ok, embedded-db. Owns its body,
 * header, header icon + label, type-specific body content, and the
 * full set of `NodePort` snap circles (left/right + indexed for
 * splitter/constructor + top/bottom for send).
 *
 * Replaces ProcessRenderer's inline `buildProcessNode + buildNodeBody +
 * buildNodePorts` trio. Connection rendering reads port positions from
 * `portLocalPos(name)` so lines land on the visible port circles, not
 * on the body's edge midpoint.
 *
 * Landmark types (trigger / embedded-db / ok) compose a
 * `LandmarkNodeVisual` internally for the glow + concurrency counter;
 * the outer visual's `update()` forwards the snapshot. Non-landmark
 * types ignore `update()`.
 */

const FONT = '"Space Mono", monospace';
const HEADER_H = 22;

const COLORS = {
	textPrimary: 0x1b2332,
	textSecondary: 0x656d76,
	textDim: 0x8b949e,
	processBg: 0xffffff,
	processBorder: 0xdce3ea,
	processHeaderBg: 0xf6f8fa,
	triggerBg: 0xfff0f2,
	triggerBorder: 0xffc0c8,
	triggerAccent: 0xff1744,
	dotPacket: 0xff1744,
	dotQuery: 0xff8800,
	dotResponse: 0x39ff14,
};

export type ProcessNodeType = ProcessNodeDef['type'];

/**
 * Per-node compute cost — most landmark nodes burn cycles on a single
 * leg of the request flow (e.g. trigger = parseRequest), but the
 * embedded-db node has TWO legs: `primary` for the request side
 * (server-side serialize-query work) and `secondary` for the response
 * side (server-side processDbResponse work). The two latencies are
 * displayed on separate lines in the cost badge.
 */
export interface ComputeCost {
	primary: number;
	primaryLabel?: string;
	secondary?: number;
	secondaryLabel?: string;
}

export function isLandmarkProcessType(t: ProcessNodeType): boolean {
	return t === 'trigger' || t === 'embedded-db' || t === 'ok';
}

export function landmarkColorFor(t: ProcessNodeType): number {
	switch (t) {
		case 'trigger': return COLORS.dotPacket;
		case 'embedded-db': return COLORS.dotQuery;
		case 'ok': return COLORS.dotResponse;
		default: return COLORS.textDim;
	}
}

export function processNodeColors(type: ProcessNodeType): {
	bgColor: number; borderColor: number; accentColor: number;
} {
	if (type === 'trigger') {
		return {
			bgColor: COLORS.triggerBg,
			borderColor: COLORS.triggerBorder,
			accentColor: COLORS.triggerAccent,
		};
	}
	return {
		bgColor: COLORS.processBg,
		borderColor: COLORS.processBorder,
		accentColor: COLORS.textSecondary,
	};
}

export function processNodeIcon(type: ProcessNodeType): string {
	switch (type) {
		case 'trigger': return '⚡';
		case 'splitter': return '◇';
		case 'constructor': return '⬡';
		case 'send': return '↗';
		case 'event': return '↩';
		case 'ok': return '✓';
		case 'embedded-db': return '▤';
		default: return '•';
	}
}

export function processNodeWidth(node: ProcessNodeDef): number {
	switch (node.type) {
		case 'trigger': return 130;
		case 'splitter': return 95;
		case 'constructor': return 115;
		case 'send': return 120;
		case 'event': return 120;
		case 'ok': return 130;
		case 'embedded-db': {
			const fields = (node.meta?.fields as unknown as string[]) || [];
			return fields.length > 0 ? 130 : 110;
		}
		default: return 120;
	}
}

export function processNodeHeight(node: ProcessNodeDef): number {
	switch (node.type) {
		case 'splitter': {
			const fields = (node.meta?.fields as unknown as string[]) || [];
			return HEADER_H + fields.length * 20 + 8;
		}
		case 'constructor': {
			const fields = (node.meta?.fields as unknown as string[]) || [];
			return HEADER_H + fields.length * 20 + 18;
		}
		case 'trigger': {
			const fields = (node.meta?.fields as unknown as string[]) || [];
			if (fields.length === 0) return 54;
			return HEADER_H + fields.length * 20 + 8;
		}
		case 'send': return 58;
		case 'event': return 50;
		case 'ok': return 60;
		case 'embedded-db': {
			const fields = (node.meta?.fields as unknown as string[]) || [];
			if (fields.length === 0) return 50;
			return HEADER_H + fields.length * 20 + 28;
		}
		default: return 50;
	}
}

export interface ProcessBodySnapshot {
	pulseAlpha: number;
	count: number;
	glowColor: number;
}

export class ProcessBodyNodeVisual extends NodeVisual<ProcessBodySnapshot> {
	readonly node: ProcessNodeDef;
	readonly width: number;
	readonly height: number;
	readonly headerH: number = HEADER_H;
	readonly isLandmark: boolean;
	private landmark: LandmarkNodeVisual | null = null;
	private ports: Map<string, NodePort> = new Map();

	constructor(node: ProcessNodeDef) {
		super();
		this.node = node;
		this.width = processNodeWidth(node);
		this.height = processNodeHeight(node);
		this.isLandmark = isLandmarkProcessType(node.type);

		const { bgColor, borderColor } = processNodeColors(node.type);
		const w = this.width;
		const h = this.height;
		const hw = w / 2;
		const hh = h / 2;

		// Body
		const body = new Graphics();
		body.roundRect(-hw, -hh, w, h, CORNER_RADIUS);
		body.fill(bgColor);
		body.stroke({ color: borderColor, width: 1.5 });
		this.container.addChild(body);

		// Header bar — rounded top corners, squared-off bottom.
		const header = new Graphics();
		header.roundRect(-hw, -hh, w, this.headerH, CORNER_RADIUS);
		header.rect(-hw, -hh + CORNER_RADIUS, w, this.headerH - CORNER_RADIUS);
		header.fill(node.type === 'trigger' ? borderColor : COLORS.processHeaderBg);
		this.container.addChild(header);

		if (node.type === 'trigger') {
			// Trigger header reads horizontally as "POST /api/posts" — the
			// method becomes the pill, the endpoint follows it. The colored
			// header + lightning-bolt-coloured pill already mark this as
			// the entry point, so no separate "TRIGGER" caption.
			const method = (node.meta?.method as string) || 'POST';
			const endpoint = (node.meta?.endpoint as string) || '';

			const badge = new Graphics();
			badge.roundRect(-hw + 8, -hh + (this.headerH - 14) / 2, 32, 14, 3);
			badge.fill(COLORS.triggerAccent);
			this.container.addChild(badge);
			const badgeText = new Text({
				text: method,
				style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: 0xffffff, fontWeight: '700' }),
			});
			badgeText.anchor.set(0.5, 0.5);
			badgeText.x = -hw + 8 + 16;
			badgeText.y = -hh + this.headerH / 2;
			this.container.addChild(badgeText);

			const ep = new Text({
				text: endpoint,
				style: new TextStyle({
					fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary, fontWeight: '700',
				}),
			});
			ep.anchor.set(0, 0.5);
			ep.x = -hw + 8 + 32 + 6;
			ep.y = -hh + this.headerH / 2;
			this.container.addChild(ep);
		} else {
			// Header icon + label for every other node type.
			const icon = new Text({
				text: processNodeIcon(node.type),
				style: new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary }),
			});
			icon.anchor.set(0, 0.5);
			icon.x = -hw + 8;
			icon.y = -hh + this.headerH / 2;
			this.container.addChild(icon);

			const hLabel = new Text({
				text: node.label,
				style: new TextStyle({
					fontFamily: FONT, fontSize: 10, fill: COLORS.textPrimary, fontWeight: '700',
				}),
			});
			hLabel.anchor.set(0, 0.5);
			hLabel.x = -hw + 22;
			hLabel.y = -hh + this.headerH / 2;
			this.container.addChild(hLabel);
		}

		// Type-specific body content (badges, fields, sublabels).
		this.buildBodyContent(node, -hw + 8, -hh + this.headerH + 8, w - 16, borderColor);

		// Snap ports — registered in `this.ports`, then mounted as visuals.
		this.buildPorts(node, hw, hh, borderColor);

		// Landmark decoration — embedded so the outer visual is the only
		// thing registered with ProcessRenderer. update(snap) forwards.
		if (this.isLandmark) {
			this.landmark = new LandmarkNodeVisual({ headerH: this.headerH, halfW: hw });
			this.container.addChild(this.landmark.container);
		}

		// Cost / latency badge below the body. Most compute nodes have
		// a single cycle figure; the embedded-db node has two — one for
		// issuing the query (`serializeQuery`) and one for processing
		// the DB response (`processDbResponse`) — so it gets a
		// two-line label.
		this.costText = new Text({
			text: '',
			style: new TextStyle({
				fontFamily: FONT, fontSize: 9, fill: COLORS.textDim,
				align: 'center',
			}),
		});
		this.costText.anchor.set(0.5, 0);
		this.costText.x = 0;
		this.costText.y = hh + 4;
		this.container.addChild(this.costText);
	}

	private costText!: Text;
	private cycleCost: ComputeCost = { primary: 0 };

	/**
	 * Tell the visual how many vHz cycles this node consumes and what
	 * the server's current `cpuSpeed` is (cycles/sec/core). Latency =
	 * `cycles / cpuSpeed * 1000` per leg.
	 *
	 * Most node types pass `{ primary: cycles }`. The embedded-db node
	 * passes `{ primary, primaryLabel: 'send', secondary, secondaryLabel: 'recv' }`
	 * to render the two-leg breakdown (request out + response in).
	 * Cores enable parallelism but don't speed up an individual task,
	 * so they don't appear in the formula.
	 */
	setComputeContext(cycles: ComputeCost | number, cpuSpeed: number): void {
		const cost: ComputeCost = typeof cycles === 'number' ? { primary: cycles } : cycles;
		this.cycleCost = cost;
		const lines: string[] = [];
		const fmt = (label: string | undefined, n: number): string => {
			const ms = cpuSpeed > 0 ? (n / cpuSpeed) * 1000 : 0;
			const body = `${n}cy · ${ms.toFixed(0)}ms`;
			return label ? `${label}: ${body}` : body;
		};
		if (cost.primary > 0) lines.push(fmt(cost.primaryLabel, cost.primary));
		if (cost.secondary && cost.secondary > 0) {
			lines.push(fmt(cost.secondaryLabel, cost.secondary));
		}
		const text = lines.join('\n');
		if (this.costText.text !== text) this.costText.text = text;
	}

	/** Read current cycle cost (for testing / introspection). */
	get computeCycleCost(): ComputeCost { return this.cycleCost; }

	update(snap: ProcessBodySnapshot): void {
		if (!this.landmark) return;
		this.landmark.update({
			pulseAlpha: snap.pulseAlpha,
			count: snap.count,
			glowColor: snap.glowColor,
			bodyW: this.width,
			bodyH: this.height,
			headerH: this.headerH,
		});
	}

	override portLocalPos(name: string): { x: number; y: number; side: PerimeterSide } | null {
		const p = this.ports.get(name);
		if (!p) return null;
		return { x: p.localX, y: p.localY, side: p.side };
	}

	/** The framework `Adapter` (NodePort) registered under `name`, or null. */
	port(name: string): NodePort | null {
		return this.ports.get(name) ?? null;
	}

	private addPort(name: string, x: number, y: number, side: PerimeterSide, borderColor: number): void {
		const port = new NodePort({ x, y, side, borderColor });
		this.ports.set(name, port);
		// Use the framework's addChild so Canvas adoption traverses the
		// port (and registers it for worldPos / hit-test / z-order).
		this.addChild(port);
	}

	private buildPorts(node: ProcessNodeDef, hw: number, hh: number, borderColor: number): void {
		const fields = (node.meta?.fields as unknown as string[]) || [];

		if (node.type === 'trigger' && fields.length > 0) {
			// Single left port aligned with the header so the queue→trigger
			// line meets the colored header bar (where the method pill
			// sits), not the field rows.
			this.addPort('left', -hw, -hh + this.headerH / 2, 'left', borderColor);
			// Right ports — one per field row, body rows start right
			// below the header (no badge band any more).
			for (let i = 0; i < fields.length; i++) {
				const portY = -hh + this.headerH + 8 + i * 20 + 6;
				this.addPort(`right-${i}`, hw, portY, 'right', borderColor);
			}
			// Generic 'right' aliases the first field port for convenience.
			this.addPort('right', hw, -hh + this.headerH + 8 + 6, 'right', borderColor);
			return;
		}

		if (node.type === 'splitter' && fields.length > 0) {
			this.addPort('left', -hw, 0, 'left', borderColor);
			for (let i = 0; i < fields.length; i++) {
				const portY = -hh + this.headerH + 8 + i * 20 + 6;
				this.addPort(`right-${i}`, hw, portY, 'right', borderColor);
			}
			return;
		}

		if (node.type === 'constructor' && fields.length > 0) {
			for (let i = 0; i < fields.length; i++) {
				const portY = -hh + this.headerH + 8 + i * 20 + 6;
				this.addPort(`left-${i}`, -hw, portY, 'left', borderColor);
			}
			this.addPort('right', hw, 0, 'right', borderColor);
			return;
		}

		if (node.type === 'embedded-db' && fields.length > 0) {
			for (let i = 0; i < fields.length; i++) {
				const portY = -hh + this.headerH + 8 + i * 20 + 6;
				this.addPort(`left-${i}`, -hw, portY, 'left', borderColor);
			}
			this.addPort('right', hw, 0, 'right', borderColor);
			// Bottom port for the renderer-level Link down to the
			// loopback adapter (visualises the DB hop through 127.0.0.1).
			this.addPort('bottom', 0, hh, 'bottom', borderColor);
			return;
		}

		// Default: single left + right ports at vertical centre.
		this.addPort('left', -hw, 0, 'left', borderColor);
		this.addPort('right', hw, 0, 'right', borderColor);

		// `send` (Write DB / Query DB) and `ok` (Send 200 OK) both expose
		// top + bottom ports too. The relay sits below the row, so the
		// response leg out of the OK node naturally exits via `bottom`
		// instead of attempting a U-turn out of `right`. Without these
		// directional ports, the OK→relay line would have to backtrack
		// across the entire pipeline and the geometry breaks.
		if (node.type === 'send' || node.type === 'ok') {
			this.addPort('top', 0, -hh, 'top', borderColor);
			this.addPort('bottom', 0, hh, 'bottom', borderColor);
		}
	}

	private buildBodyContent(
		node: ProcessNodeDef, x: number, y: number, maxW: number, borderColor: number,
	): void {
		const c = this.container;
		switch (node.type) {
			case 'trigger': {
				// Method + endpoint live in the header now (built in the
				// constructor). Body is just the field rows the trigger
				// emits — one row per field, separator above each.
				const fields = (node.meta?.fields as unknown as string[]) || [];
				for (let i = 0; i < fields.length; i++) {
					const rowY = y + i * 20;
					if (i > 0) {
						const sep = new Graphics();
						sep.moveTo(x - 4, rowY - 4);
						sep.lineTo(x + maxW + 4, rowY - 4);
						sep.stroke({ color: borderColor, width: 0.5 });
						c.addChild(sep);
					}
					const ft = new Text({
						text: fields[i],
						style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
					});
					ft.x = x;
					ft.y = rowY;
					c.addChild(ft);
				}
				break;
			}
			case 'splitter': {
				const fields = (node.meta?.fields as unknown as string[]) || [];
				for (let i = 0; i < fields.length; i++) {
					const rowY = y + i * 20;
					if (i > 0) {
						const sep = new Graphics();
						sep.moveTo(x - 4, rowY - 4);
						sep.lineTo(x + maxW + 4, rowY - 4);
						sep.stroke({ color: borderColor, width: 0.5 });
						c.addChild(sep);
					}
					const ft = new Text({
						text: fields[i],
						style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
					});
					ft.x = x;
					ft.y = rowY;
					c.addChild(ft);
				}
				break;
			}
			case 'constructor': {
				const fields = (node.meta?.fields as unknown as string[]) || [];
				for (let i = 0; i < fields.length; i++) {
					const rowY = y + i * 20;
					if (i > 0) {
						const sep = new Graphics();
						sep.moveTo(x - 4, rowY - 4);
						sep.lineTo(x + maxW + 4, rowY - 4);
						sep.stroke({ color: borderColor, width: 0.5 });
						c.addChild(sep);
					}
					const ft = new Text({
						text: fields[i],
						style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
					});
					ft.x = x + 10;
					ft.y = rowY;
					c.addChild(ft);
				}
				if (node.meta?.query) {
					const qt = new Text({
						text: '→ ' + (node.meta.query as string),
						style: new TextStyle({ fontFamily: FONT, fontSize: 8, fill: COLORS.textDim }),
					});
					qt.x = x;
					qt.y = y + fields.length * 20 + 2;
					c.addChild(qt);
				}
				break;
			}
			case 'send': {
				const st = new Text({
					text: node.sublabel || '',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
				});
				st.x = x;
				st.y = y;
				c.addChild(st);
				if (node.meta?.tier) {
					const tt = new Text({
						text: node.meta.tier as string,
						style: new TextStyle({ fontFamily: FONT, fontSize: 8, fill: COLORS.textDim }),
					});
					tt.x = x;
					tt.y = y + 14;
					c.addChild(tt);
				}
				break;
			}
			case 'event': {
				const et = new Text({
					text: node.sublabel || '',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textDim }),
				});
				et.x = x;
				et.y = y;
				c.addChild(et);
				break;
			}
			case 'embedded-db': {
				const fields = (node.meta?.fields as unknown as string[]) || [];
				if (fields.length > 0) {
					for (let i = 0; i < fields.length; i++) {
						const rowY = y + i * 20;
						if (i > 0) {
							const sep = new Graphics();
							sep.moveTo(x - 4, rowY - 4);
							sep.lineTo(x + maxW + 4, rowY - 4);
							sep.stroke({ color: borderColor, width: 0.5 });
							c.addChild(sep);
						}
						const ft = new Text({
							text: fields[i],
							style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
						});
						ft.x = x + 10;
						ft.y = rowY;
						c.addChild(ft);
					}
					const baseY = y + fields.length * 20 + 2;
					if (node.meta?.query) {
						const qt = new Text({
							text: '→ ' + (node.meta.query as string),
							style: new TextStyle({ fontFamily: FONT, fontSize: 8, fill: COLORS.textDim }),
						});
						qt.x = x;
						qt.y = baseY;
						c.addChild(qt);
					}
					if (node.sublabel) {
						const sl = new Text({
							text: node.sublabel,
							style: new TextStyle({ fontFamily: FONT, fontSize: 8, fill: COLORS.textDim }),
						});
						sl.x = x;
						sl.y = baseY + 12;
						c.addChild(sl);
					}
				}
				break;
			}
			case 'ok': {
				// Status badge ("200") + recipient detail.
				const badge = new Graphics();
				badge.roundRect(x, y, 28, 14, 3);
				badge.fill(COLORS.textPrimary);
				c.addChild(badge);
				const bt = new Text({
					text: '200',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: 0xffffff, fontWeight: '700' }),
				});
				bt.anchor.set(0.5, 0.5);
				bt.x = x + 14;
				bt.y = y + 7;
				c.addChild(bt);
				const detail = new Text({
					text: node.sublabel || '→ original sender',
					style: new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.textSecondary }),
				});
				detail.x = x;
				detail.y = y + 18;
				c.addChild(detail);
				break;
			}
			default:
				break;
		}
	}
}

export { pulseAlphaFor };

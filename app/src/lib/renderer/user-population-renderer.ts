import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import type { Ticker } from 'pixi.js';
import type { UserPopulationMember } from '../game/users';

/**
 * UserPopulationRenderer — draws the user population inside the Internet
 * container for UserManager-driven scenarios (the agent-driven counterpart
 * is `InternetBoxRenderer`).
 *
 * Each user is an emoji face whose expression tracks the satisfaction the
 * SIMULATION computes (UserManager owns that state; we only read a snapshot
 * each frame — see CLAUDE.md "simulation owns state"). A face pulses briefly
 * when its user fires a request, and shows a profile-colored name tag so the
 * different user classes (e.g. visitors vs. signer) are distinguishable.
 *
 * Mirrors the framework principle behind the auto-rendered NIC adapter: the
 * internet node ALWAYS shows its population, derived from sim state, so you
 * can't end up with an empty internet box just because traffic happens to be
 * UserManager-driven rather than agent-driven.
 */

const FONT = '"Space Mono", monospace';

const COLORS = {
	header: 0x8b949e,
	name: 0x1b2332,
};

// A stable palette indexed by first-seen profile id, so each user class gets
// its own tag color without the scenario having to specify one.
const PROFILE_PALETTE = [0x2563eb, 0x16a34a, 0xe16f24, 0x9333ea, 0x0891b2, 0xdb2777];

const headerStyle = new TextStyle({ fontFamily: FONT, fontSize: 10, fill: COLORS.header, letterSpacing: 1 });
const nameStyle = new TextStyle({ fontFamily: FONT, fontSize: 9, fill: COLORS.name });
// Emoji are colored by the OS — leave fill default and skip the mono font.
const faceStyle = new TextStyle({ fontSize: 30 });

/** Satisfaction (0–100) + churn → face glyph. Mirrors InternetBoxRenderer. */
function faceForUser(satisfaction: number, churned: boolean): string {
	if (churned) return '💀';
	if (satisfaction >= 80) return '😄';
	if (satisfaction >= 60) return '🙂';
	if (satisfaction >= 40) return '😐';
	if (satisfaction >= 20) return '😟';
	return '😡';
}

function bucketFor(satisfaction: number, churned: boolean): number {
	if (churned) return -1;
	return Math.min(4, Math.floor(satisfaction / 20));
}

interface AvatarVisual {
	root: Container;
	face: Text;
	name: Text;
	tag: Graphics;
	bucket: number;
}

const CELL_W = 76;
const CELL_H = 70;
const PAD_X = 16;
const PAD_TOP = 30; // below the header
/** Pulse window in inflated game-ms after a request emission. */
const PULSE_WINDOW_MS = 500;

export class UserPopulationRenderer {
	private readonly root: Container;
	private readonly grid: Container;
	private readonly ticker: Ticker;
	private readonly tickerFn: () => void;
	private readonly getSnapshot: () => UserPopulationMember[];
	private readonly bounds: { width: number; height: number };

	/** Pooled avatar visuals, keyed by user id — never recreated per frame. */
	private avatars: Map<string, AvatarVisual> = new Map();
	private profileColor: Map<string, number> = new Map();

	constructor(
		parent: Container,
		ticker: Ticker,
		getSnapshot: () => UserPopulationMember[],
		bounds: { width: number; height: number },
	) {
		this.ticker = ticker;
		this.getSnapshot = getSnapshot;
		this.bounds = bounds;

		this.root = new Container();
		parent.addChild(this.root);

		const header = new Text({ text: 'USERS', style: headerStyle });
		header.x = PAD_X;
		header.y = 8;
		this.root.addChild(header);

		this.grid = new Container();
		this.grid.x = 0;
		this.grid.y = 0;
		this.root.addChild(this.grid);

		this.tickerFn = () => this.draw();
		this.ticker.add(this.tickerFn);
	}

	private colorForProfile(profileId: string): number {
		let c = this.profileColor.get(profileId);
		if (c === undefined) {
			c = PROFILE_PALETTE[this.profileColor.size % PROFILE_PALETTE.length];
			this.profileColor.set(profileId, c);
		}
		return c;
	}

	private draw(): void {
		const users = this.getSnapshot();
		const cols = Math.max(1, Math.floor((this.bounds.width - PAD_X) / CELL_W));

		const present = new Set<string>();
		for (let i = 0; i < users.length; i++) {
			const u = users[i];
			present.add(u.id);
			const col = i % cols;
			const row = Math.floor(i / cols);
			const cx = PAD_X + col * CELL_W + CELL_W / 2;
			const cy = PAD_TOP + row * CELL_H + CELL_H / 2;

			let av = this.avatars.get(u.id);
			if (!av) {
				const rootC = new Container();
				const face = new Text({ text: faceForUser(u.satisfaction, u.churned), style: faceStyle });
				face.anchor.set(0.5);
				const tag = new Graphics();
				const name = new Text({ text: u.name, style: nameStyle });
				name.anchor.set(0.5, 0);
				name.y = 18;
				rootC.addChild(tag);
				rootC.addChild(face);
				rootC.addChild(name);
				this.grid.addChild(rootC);
				av = { root: rootC, face, name, tag, bucket: Number.NaN };
				this.avatars.set(u.id, av);
			}

			av.root.x = cx;
			av.root.y = cy;

			// Only re-rasterize the emoji when the satisfaction bucket changes.
			const bucket = bucketFor(u.satisfaction, u.churned);
			if (bucket !== av.bucket) {
				av.bucket = bucket;
				av.face.text = faceForUser(u.satisfaction, u.churned);
			}

			// Brief scale pulse right after this user fires a request.
			const t = u.msSinceEmit;
			const pulse = t >= 0 && t < PULSE_WINDOW_MS ? 1 + 0.28 * (1 - t / PULSE_WINDOW_MS) : 1;
			av.face.scale.set(pulse);
			av.root.alpha = u.churned ? 0.5 : 1;

			// Profile-colored name tag (redrawn cheaply; a tiny underline).
			const color = this.colorForProfile(u.profileId);
			av.tag.clear();
			av.tag.roundRect(-3, 16, 6, 3, 1.5).fill(color);
		}

		// Retire avatars for users that vanished (scenario quirks / reset).
		for (const [id, av] of this.avatars) {
			if (present.has(id)) continue;
			av.root.destroy({ children: true });
			this.avatars.delete(id);
		}
	}

	destroy(): void {
		this.ticker.remove(this.tickerFn);
		for (const av of this.avatars.values()) av.root.destroy({ children: true });
		this.avatars.clear();
		this.root.destroy({ children: true });
	}
}

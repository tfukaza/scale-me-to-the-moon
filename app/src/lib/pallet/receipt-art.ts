import { stamp } from './cargo';
import type { Mount } from './tracking';
import type { DeliveryPolicy, ReceiptBook } from './receipts';
import type { Tray } from './yard';
import parts from './receipts.json';

type Pen = CanvasRenderingContext2D;
export const receiptArt = '/machines/pallet-receipts.png';

// The stroke measures solid paper. Keep its top shadow above the sheet
// and the bottom shadow inside the slot, behind the rollers.
export function printTicket(c: Pen, img: HTMLImageElement, x: number, lip: number, rise: number, mark = 0) {
	if (rise <= 0) return;
	const [sx, sy, w, , dx] = parts.paper[mark];
	const height = rise + parts.paperPadding;
	c.drawImage(img, sx, sy, w, height, x + dx, lip - height, w, height);
}

function slip(c: Pen, img: HTMLImageElement, x: number, lip: number, mark: number, fraction: number) {
	const h = parts.paper[mark][3] - 2 * parts.paperPadding;
	printTicket(c, img, x, lip, Math.round(h * Math.min(1, Math.max(0, fraction))), mark);
}

export function catchSlip(
	c: Pen,
	img: HTMLImageElement,
	x: number,
	y: number,
	policy: DeliveryPolicy,
	t: Tray | undefined,
	now: number,
	still: boolean,
	mount: Mount,
) {
	stamp(c, img, x, y, parts.catch[Number(policy.ack === 'commit')]);
	const r = t?.receipt;
	let pose = 0;
	if (t && r && (r.held || r.ackAt < Infinity)) {
		const out = now - r.ackAt;
		const retained = r.held;
		const entry = now - r.admittedAt;
		const opening = retained ? (still ? 1 : Math.min(1, entry / 12)) : still ? 0 : Math.max(0, 1 - out / 16);
		pose = Math.round(6 * opening);
		slip(c, img, x - 22, y - 10, t.order.key, opening);
		if (retained && t.stage === 'sort') mount(t, x - 22, y - 4, true);
	}
	stamp(c, img, x, y, parts.jaws[pose]);
}

export function printSlips(
	c: Pen,
	img: HTMLImageElement,
	x: number,
	y: number,
	book: ReceiptBook,
	now: number,
	still: boolean,
) {
	const die = book.policy.die === 'append' ? 0 : book.policy.die === 'group' ? 1 : 2;
	const age = now - (book.last?.committedAt ?? -Infinity);
	const stroke = age < 42 ? (still ? 6 : Math.round(6 * Math.sin((Math.PI * age) / 42))) : 0;
	stamp(c, img, x, y, parts.press[die * 7 + stroke]);
	// Three sockets. Each new paper goes to the next open slot. If a key
	// already exists the die pushes its original slip down and releases it.
	const first = Math.max(0, book.slips.length - parts.slots.length);
	for (let i = first; i < book.slips.length; i++) {
		const s = book.slips[i];
		const press = book.last?.matched === s.id ? stroke : 0;
		const [dx, dy] = parts.slots[i - first];
		slip(c, img, x + dx, y - 14 + dy, 2 + s.mark, (still ? 1 : Math.min(1, (now - s.at) / 30)) - press / 18);
	}
	stamp(c, img, x, y, parts.lip[0]);
}

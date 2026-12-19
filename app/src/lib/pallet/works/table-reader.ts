import { QueryTable } from '../../game/resources/query-table';
import { aperture, stamp } from '../cargo';
import { readerHousing } from '../vault';
import atlas from '../table-reader.json';
import { gridLoad, kitFrame } from './grid-cargo';
import type { Mark } from './types';
import { groundOffset } from '$lib/render/workshop-camera';

export const readerArt = '/machines/table-reader.png';

interface Stroke { readonly start: number; readonly end: number }
interface Service extends Stroke { readonly frame: number; readonly checks: number; readonly writing: boolean }
interface Transfer extends Stroke { readonly frame: number }
interface Drawer extends Transfer { readonly index: number; readonly writing: boolean }

/** Reservations on one serial resource, sorted once for exact seeks. */
class Lane<T extends Stroke> {
	private head = 0;
	readonly jobs: T[] = [];
	active?: T;
	last?: T;
	progress = 0;

	seek(now: number) {
		const jobs = this.jobs;
		while (this.head && jobs[this.head - 1].end > now) this.head--;
		while (this.head < jobs.length && jobs[this.head].end <= now) this.head++;
		const job = jobs[this.head];
		this.active = job && job.start <= now ? job : undefined;
		this.last = this.active ?? jobs[this.head - 1];
		this.progress = this.active ? (now - job.start) / (job.end - job.start) : 0;
	}
}

/** The database may already be reading another page while the preceding
 * result is still being serialized. An arrival at Node records the earlier
 * reservation on the sending adapter, not a second interval on the disk. */
export class TableReader {
	readonly disk = new Lane<Service>();
	readonly output = new Lane<Transfer>();
	readonly drawers?: Lane<Drawer>;
	travel = 0;
	intake = 1;

	constructor(pad: number, marks: readonly Mark[], readonly indexed: boolean, collator = false) {
		if (collator) this.drawers = new Lane<Drawer>();
		for (const m of marks) {
			if (m.pad === pad && (m.tableChecks !== undefined || m.recordWork) && m.until !== undefined) {
				this.disk.jobs.push({ start: m.at, end: m.until, frame: kitFrame(m.tableInput), checks: m.tableChecks ?? 0, writing: m.op === 'write' });
				if (m.recordWork && this.drawers) {
					for (const rows of [m.recordWork.reads, m.recordWork.writes]) {
						const writing = rows === m.recordWork.writes;
						rows.forEach(({ start, end, cargo }, index) =>
							this.drawers!.jobs.push({ start, end, frame: kitFrame(cargo), index, writing }));
					}
				}
			}
			const result = m.tableReturn;
			if (m.from !== pad || !result || !m.adapter) continue;
			const frame = result.kind === 'row' ? kitFrame(result.cargo) : kitFrame(undefined, result.kind === 'receipt');
			this.output.jobs.push({ start: m.adapter.start, end: m.adapter.end, frame });
		}
		this.output.jobs.sort((a, b) => a.start - b.start);
	}

	seek(now: number) {
		this.disk.seek(now);
		this.output.seek(now);
		this.drawers?.seek(now);
		const job = this.disk.active;
		// Never stretch the intake stroke across a long scan. A waiting
		// request has reached the reader by the first row check.
		this.intake = job ? Math.min(1, (now - job.start) / Math.min(
			QueryTable.setup, (job.end - job.start) / 4,
		)) : 1;
		// A write takes one complete stroke. On a lookup the gear advances
		// one detent per record. Keep the drive still during disk setup.
		this.travel = !job ? 0 : this.drawers ? this.drawers.progress : job.writing ? this.disk.progress :
			QueryTable.checkProgress(job.start, job.checks, now) / 8;
	}
}

export function drawTableReader(c: CanvasRenderingContext2D, vault: HTMLImageElement, art: HTMLImageElement,
	cargo: HTMLImageElement, x: number, y: number, reader: TableReader, waiting: readonly Mark[], still: boolean, alarm: boolean) {
	const { disk, output, indexed } = reader;
	readerHousing(c, vault, x, y, !!disk.active, !!disk.active?.writing, disk.progress, still, alarm);
	stamp(c, art, x, y, atlas.base);
	if (indexed) stamp(c, art, x, y, atlas.comb);
	if (disk.active) {
		const poses = atlas.scans[Number(indexed)];
		const pose = still ? 5 : Math.floor(reader.travel * poses.length) % poses.length;
		stamp(c, art, x, y, poses[pose]);
	}
	// Only the current transaction occupies the register. Read strokes
	// for rebuilding a snapshot finish before its writes take the bank.
	const bank = reader.drawers;
	if (bank) {
		stamp(c, art, x, y, atlas.casing);
		const row = bank.last;
		if (row) {
			const contacts = atlas.lamps[Number(row.writing)];
			for (let i = 0; i <= row.index % contacts.length; i++) stamp(c, art, x, y, contacts[i]);
		}
		if (bank.active) {
			const [u, v] = atlas.chase;
			const ax = x + u, ay = y - groundOffset + v;
			const depth = still ? 0 : Math.round(32 * Math.max(0, 1 - Math.min(bank.progress, 1 - bank.progress) * 5));
			if (depth) aperture(c, ax, ay, 13);
			gridLoad(c, cargo, bank.active.frame, ax, ay + depth);
			if (depth) c.restore();
		}
	}
	// The admission shoe is a different physical place from the output
	// rollers. Drop one ticket through it and settle the waiting stack
	// by exactly that load’s height when the processor becomes available.
	const [a, b] = atlas.inlet;
	const left = x + a, top = y - groundOffset + b;
	const pitch = disk.active?.writing ? 25 : 10;
	const fall = still ? 32 : Math.round(reader.intake * 32);
	if (disk.active && fall < 32) {
		aperture(c, left, top, 13);
		gridLoad(c, cargo, disk.active.frame, left, top + fall);
		c.restore();
	}
	let lift = Math.max(0, pitch - fall);
	for (let i = 0; i < Math.min(3, waiting.length); i++) {
		const mark = waiting[i];
		if (lift) stamp(c, art, x, y - lift, atlas.fork);
		gridLoad(c, cargo, kitFrame(mark.tableInput), left, top - lift);
		lift += mark.tableInput === undefined ? 10 : 25;
	}
	if (!output.active) return;
	const t = still ? 0.5 : output.progress;
	stamp(c, art, x, y, atlas.feed[Math.floor(t * atlas.feed.length)]);
	// The transfer is fully supported between the two recessed shoes.
	// Once its foot is at the outlet, lower it through the deck into fiber.
	const slide = Math.min(1, Math.max(0, (t - 0.18) / 0.56));
	const [u, v] = atlas.seat;
	const dx = x + u + Math.round((atlas.mouth[0] - u) * slide);
	const dy = y - groundOffset + v + Math.round((atlas.mouth[1] - v) * slide);
	const drop = Math.round(Math.max(0, 1 - t / 0.18, (t - 0.74) / 0.26) * 32);
	if (drop) aperture(c, dx, dy, 13);
	gridLoad(c, cargo, output.active.frame, dx, dy + drop);
	if (drop) c.restore();
}

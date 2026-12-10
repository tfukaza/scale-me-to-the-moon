import { HttpService, matchingReply, type HttpReceipt } from '../factory/http-service';

export type GuestbookStorage = 'remote' | 'local' | 'closed';
export const workshopSignature = 'visitor-signature';
const guestbookStore = 'guestbook-store';

export class GuestbookWorkshop {
	readonly service: HttpService;
	private write?: HttpReceipt;
	private read?: HttpReceipt;
	private mode: GuestbookStorage;
	get storage() { return this.mode; }

	constructor(storage: GuestbookStorage, signed = false, verified = false) {
		this.mode = storage;
		this.service = new HttpService(storage === 'remote' ? { storage: { kind: 'remote' } } : {
			storage: { kind: 'module', id: guestbookStore },
			appModules: { app: [{ id: guestbookStore, kind: 'sqlite', open: storage === 'local' }] },
		});
		if (signed) {
			this.sign();
			this.advance(1000);
		}
		if (verified) {
			this.readBack();
			this.advance(1000);
		}
	}
	openFile() {
		if (this.mode !== 'closed' || !this.service.setStorageModuleOpen('app', guestbookStore, true)) return false;
		this.mode = 'local';
		this.write = undefined;
		return true;
	}
	sign() {
		if (this.snapshot().pending) return;
		this.read = undefined;
		this.write = this.service.request({ path: '/posts', method: 'POST', key: workshopSignature });
	}
	readBack() {
		if (this.snapshot().pending || !matchingReply(this.write)) return;
		this.read = this.service.request({ path: '/posts', method: 'GET', key: workshopSignature });
	}
	advance(milliseconds: number) {
		this.service.advanceTo(this.service.time + milliseconds);
	}
	snapshot() {
		const pending = [this.write, this.read].some(reply => reply && reply.end === undefined);
		const signed = matchingReply(this.write);
		const verified = matchingReply(this.read);
		const path = (reply?: HttpReceipt) => reply ? {
			hops: reply.hops.slice(), status: reply.end === undefined ? undefined : reply.status, record: reply.record,
			delivered: matchingReply(reply), pending: reply.end === undefined,
		} : undefined;
		return {
			pending, signed, verified,
			passed: signed && verified && this.mode === 'local',
			servers: this.service.board.nodes.some(node => node.kind === 'primary') ? 1 : 0,
			write: path(this.write),
			read: path(this.read),
		};
	}
}

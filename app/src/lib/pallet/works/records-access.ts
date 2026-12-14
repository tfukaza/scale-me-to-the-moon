import { decide, type AccessIdentity, type Requirement } from '../../game/resources/policy';
import { Trial, type Wiring } from './records-core';

interface CheckRequest {
	at: number;
	actor: string;
	account: 'guest' | 'worker' | 'merchant';
	action: 'browse' | 'private' | 'total' | 'edit';
	bypass?: boolean;
	allow: boolean;
}
export interface Access {
	op: 'route';
	routes: readonly number[];
	checks: readonly CheckRequest[];
	owner: string;
	reader: string;
	transfer?: { at: number; owner: string };
	burst?: { waves: number; links: number; articles: number };
}

function requirement(w: Wiring, action: CheckRequest['action'], owner: string, reader: string): Requirement {
	switch (action) {
		case 'browse':
			return 'any';
		case 'private':
			return w.public ? 'deny' : 'any';
		case 'total':
			if (w.allowed === 'account') return { role: 'worker' };
			if (w.allowed === 'assigned') return { role: 'worker', subject: reader };
			return w.allowed;
		case 'edit':
			return w.edit === 'owner' ? { subject: owner } : w.edit;
	}
}

export function route(t: Trial, w: Wiring, data: Access) {
	let owner = data.owner;
	if (data.transfer) {
		const sale = data.transfer;
		t.at(sale.at, () => {
			owner = sale.owner;
			t.mark(t.now, 2, 'write', 1, 'Ownership transferred to ' + owner);
		});
	}
	for (const [i, path] of data.routes.entries()) {
		const at = i * 30;
		const actual = w.match && w.second ? path : 0;
		const ok = path === actual;
		t.count('routed', Number(ok));
		t.mark(at, 1, 'work', i, path ? '/search' : '/feed', 0);
		t.mark(
			at + 12,
			2 + actual,
			ok ? 'reply' : 'drop',
			i,
			(actual ? 'Search' : 'Feed') + (ok ? ' reached' : ' · wrong service'),
			1,
		);
	}
	for (const request of data.checks) {
		const { at, actor, account, action, allow } = request;
		const user: AccessIdentity = {
			id: actor,
			roles: [account],
			authentication: account === 'guest' ? 'anonymous' : 'authenticated',
		};
		const bypass = request.bypass && w.second;
		t.at(at, () => {
			const initial = owner;
			t.mark(at, bypass ? 2 : 1, 'work', 1, actor + ' · ' + action + (bypass ? ' via direct link' : ''), 0);
			t.at(at + 40, () => {
				const rule = requirement(w, action, w.commit ? owner : initial, data.reader);
				const accepted = (bypass && action === 'private') || decide(rule, user) === 'allowed';
				const ok = accepted === allow;
				t.count('decisions', Number(ok));
				t.count('exposed', Number(!allow && accepted));
				t.mark(
					t.now,
					2,
					accepted ? (action === 'edit' ? 'write' : 'read') : 'drop',
					1,
					actor +
						' · ' +
						action +
						(accepted ? ' allowed' : ' refused') +
						(action === 'edit' ? ' · owner ' + owner : '') +
						(ok ? '' : ' · wrong decision'),
					bypass ? 0 : 1,
				);
			});
		});
	}
	if (!data.burst) return;
	const { waves, links, articles } = data.burst;
	for (let wave = 0; wave < waves; wave++) {
		const at = 1000 + wave * 1000;
		let admitted = 0;
		for (let i = 0; i < links + articles; i++) {
			const link = i < links;
			if (link && i >= w.rate) continue;
			if (link) admitted++;
			const done = t.lanes.reserve(2, at, 20) + 20;
			if (done - at <= 200) t.count(link ? 'links' : 'articles');
			if (i === 0 || i >= links)
				t.mark(done, 2, 'reply', i, (link ? 'Redirect' : 'Article') + ' in ' + (done - at) + ' ms', 1);
		}
		t.mark(at, 1, 'work', wave, admitted + ' redirects admitted · ' + (links - admitted) + ' refused', 0);
	}
}

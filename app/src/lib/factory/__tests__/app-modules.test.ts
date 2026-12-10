import { expect, it } from 'vitest';
import { AppModules } from '../app-modules';

it('keeps local files independent on and across app hosts', () => {
	const spec = { id: 'guestbook', kind: 'sqlite', open: true } as const;
	const firstHost = new AppModules([spec, { ...spec, id: 'archive' }]);
	const secondHost = new AppModules([spec]);
	const guestbook = firstHost.storage('guestbook')!;

	expect(guestbook.access('POST', 'signature')).toBe(200);
	expect(firstHost.storage('archive')?.access('GET', 'signature')).toBe(404);
	expect(secondHost.storage('guestbook')?.access('GET', 'signature')).toBe(404);
	guestbook.setOpen(false);
	expect(guestbook.access('POST', 'closed-write')).toBe(503);
	guestbook.setOpen(true);
	expect(guestbook.access('GET', 'closed-write')).toBe(404);
	expect(guestbook.access('GET', 'signature')).toBe(200);
});

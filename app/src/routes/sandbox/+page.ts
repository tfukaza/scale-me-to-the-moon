import { redirect } from '@sveltejs/kit';
import { sandboxEnabled } from '$lib/release';
import type { PageLoad } from './$types';

export const load: PageLoad = async () => {
	if (sandboxEnabled) return { game: (await import('$lib/factory/SandboxGame.svelte')).default };
	redirect(307, '/');
};

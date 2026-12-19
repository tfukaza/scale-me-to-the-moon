import { redirect } from '@sveltejs/kit';

// The old workshop bookmark now opens the registered installation.
export const load = () => redirect(307, '/campaign?chapter=sky-prints&goal=1');

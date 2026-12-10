import { redirect } from '@sveltejs/kit';
import { tierDesk } from '$lib/campaign/availability';

export const load = () => redirect(307, tierDesk('New Grad'));

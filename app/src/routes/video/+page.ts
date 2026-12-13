import { redirect } from '@sveltejs/kit';
import { chapterLocation } from '$lib/campaign/chapters';
export const load = () => redirect(307, chapterLocation('worker-capacity')!.href);

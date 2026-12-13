import { requireStandaloneLevel } from '$lib/campaign/availability';

export const ssr = false;
export const load = () => requireStandaloneLevel();

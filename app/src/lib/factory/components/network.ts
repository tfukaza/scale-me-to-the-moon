import { component, status } from './component';
import { backbonePaths, repairSeconds } from './backbone-paths';
export const transit = component(
	['age', 'repair', 'externalDns', 'sites', 'mainRate', 'siteRate'],
	['authority', 'capacity'],
	{
		authority: {
			name: 'Authoritative DNS',
			art: 'router',
			idle: 'Advertises the authoritative DNS route.',
		},
		transit: {
			name: 'Serving path',
			art: 'app',
			idle: 'Carries requests over reachable transit paths.',
		},
	},
	() => (p) => {
		const cut = p.age >= 0 && p.age < repairSeconds[p.repair];
		const paths = backbonePaths(cut, p.externalDns > 0, p.sites > 0);
		const capacity =
			(paths.primary ? p.mainRate : 0) + (paths.secondary ? p.siteRate * p.sites : 0);
		return {
			ports: { authority: Number(paths.dns), capacity },
			phase: p.age < 0 ? undefined : cut ? 'Backbone isolated' : 'Backbone restored',
			status: {
				authority: status(
					cut
						? 'Main BGP route withdrawn' + (p.externalDns ? ' · external authority online' : '')
						: 'Main route advertised',
					paths.dns,
				),
				transit: status(
					cut ? capacity + ' requests/s via independent transit' : 'Main data center reachable',
					capacity > 0,
				),
			},
		};
	},
);
export const resolver = component(
	['requests', 'authority', 'ttl'],
	['resolved'],
	{
		resolvers: {
			name: 'Resolvers',
			art: 'cache',
			idle: 'Reuse the service address until its TTL expires.',
		},
	},
	() => {
		let expires: number[] | undefined,
			visitor = 0;
		return (p, second) => {
			expires ??= Array.from({ length: 12 }, (_, i) => Math.floor((p.ttl * i) / 12));
			let hits = 0,
				resolved = 0;
			for (let i = 0; i < p.requests; i++) {
				const group = visitor++ % expires.length;
				if (expires[group] > second) hits++;
				else if (p.authority) expires[group] = second + p.ttl;
				else continue;
				resolved++;
			}
			return {
				ports: { resolved },
				status: {
					resolvers: status(
						hits + ' cache hits · ' + (p.requests - resolved) + ' unanswered',
						resolved === p.requests,
					),
				},
			};
		};
	},
);
export const service = component(['requests', 'capacity'], ['served'], {}, () => (p) => ({
	ports: { served: Math.min(p.requests, p.capacity) },
}));
export const sampleEvery = component(['requests', 'per'], ['arrivals'], {}, () => (p) => ({
	ports: { arrivals: Math.ceil(p.requests / p.per) },
}));

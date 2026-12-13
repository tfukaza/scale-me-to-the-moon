import { burst } from './depth-capacity-packets';
import { webTiming } from '../game/pace';
import { HttpService, type HttpReceipt, type HttpDesign } from '../factory/http-service';
import type { Model } from './experiment';
import { festivalDelivery } from './edge-delivery';


/** Feed and search requests through a gateway, counted by whether each reached the service that owns its endpoint. */
export function gatewayLesson(matchEndpoints: boolean, installed?: HttpDesign): ReturnType<Model> {
	const service = new HttpService({ gateway: true, matchEndpoints, ...installed });
	const probes: HttpReceipt[] = [];
	const roles = ['Search visitor', 'Feed reader'];
	const paths = ['/api/search', '/api/feed'];
	function send(path: string, at: number) { return service.request({ path, key: path, method: 'GET' }, at); }
	const workload = [0, 1, 0, 1, 0, 1, 0, 1];
	return {
		timing: webTiming,
		floor: () => service.floor(),
		roles,
		practice(role, count) {
			const rows = Array.from({ length: count }, () => send(paths[roles.indexOf(role)], service.time));
			service.advanceTo(service.time + 1000);
			return rows.map(row => role + ' · ' + (row.status ? 'HTTP ' + row.status : 'No reply'));
		},
		step() {
			if (!probes.length) workload.forEach((role, i) => probes.push(send(paths[role], service.time + i * 500)));
			service.advanceTo(service.time + 1000);
		},
		apply() {},
		metrics: () => ({ 'Requests routed to their service': probes.filter(p =>
			p.end !== undefined && p.status === 200 && (installed?.endpoints ? installed.endpoints[p.reached ?? ''] === p.path : p.reached === (p.path === paths[0] ? 'search' : 'app'))).length }),
		visuals: () => [],
		evidence: () => [],
	};
}

const staticAssets: Model = (settings, board) => festivalDelivery(settings, board);

export const networkLessons = { staticAssets, burst };

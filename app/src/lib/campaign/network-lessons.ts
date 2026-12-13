import { burst } from './depth-capacity-packets';
import { webTiming } from '../game/pace';
import { HttpService, type HttpReceipt, type HttpDesign } from '../factory/http-service';
import type { Model } from './experiment';
import { festivalDelivery } from './edge-delivery';


export function gatewayLesson(matchEndpoints: boolean, publicOnly: boolean, filterLesson: boolean, installed?:HttpDesign): ReturnType<Model> {
	const service = new HttpService({ gateway: true, matchEndpoints, publicOnly,...installed });
	const probes: HttpReceipt[] = [];
	const roles = ['Search visitor', 'Feed reader', 'Staff'];
	const paths = ['/api/search', '/api/feed', '/internal/status'];
	function send(path: string, at: number) { return service.request({ path, key: path, method: 'GET' }, at); }
	const workload = filterLesson ? [0, 1, 2, 0, 1, 2] : [0, 1, 0, 1, 0, 1, 0, 1];
	return {
		timing: webTiming,
		floor: () => service.floor(),
		roles: filterLesson ? roles : roles.slice(0, 2),
		practice(role, count) {
			const rows = Array.from({ length: count }, () => send(paths[roles.indexOf(role)], service.time));
			service.advanceTo(service.time + 1000);
			return rows.map(row => role + ' · ' + (row.status ? 'HTTP ' + row.status : 'No reply'));
		},
		step() {
			if (!probes.length) workload.forEach((role, i) => probes.push(send(paths[role], service.time + i * (filterLesson ? 1000 : 500))));
			service.advanceTo(service.time + 1000);
		},
		apply() {},
		metrics(): Record<string, number> {
			if (!filterLesson) return { 'Requests routed to their service': probes.filter(p =>
				p.end !== undefined && p.status === 200 && (installed?.endpoints ? installed.endpoints[p.reached ?? ''] === p.path : p.reached === (p.path === paths[0] ? 'search' : 'app'))).length };
			return { 'Public replies delivered': probes.filter(p => p.path !== paths[2] && p.end !== undefined && p.status === 200).length,
				'Staff requests crossed boundary': probes.filter(p => p.path === paths[2] && p.crossed).length,
				'Requests rejected at gateway': service.rejected };
		},
		visuals: () => filterLesson ? paths.map((path, i) => {
			const group = probes.filter(p => p.path === path && p.start < service.time);
			const reached = group.filter(p => i === 2 ? p.crossed : p.end !== undefined && p.status === 200).length;
			return { label: ['Search', 'Feed', 'Staff route'][i], detail: reached + '/' + group.length +
				(i === 2 ? ' crossed the public boundary' : ' received a successful reply'), status: i === 2 && reached ? 'missed' : undefined };
		}) : [],
		evidence: () => filterLesson ? [{ title: 'HTTP gateway requests',
			columns: ['Route', 'Reached the app', 'Reply'],
			rows: probes.map(probe => [probe.path, probe.crossed ? 'Yes' : 'No',
				probe.end === undefined ? 'No reply' : 'HTTP ' + probe.status]),
			issue: probes.some(probe => probe.path === paths[2] && probe.crossed)
				? 'A staff-only request passed the public gateway.' : undefined,
		}] : [],
	};
}

const staticAssets: Model = (settings, board) => festivalDelivery(settings, board);

export const networkLessons = { staticAssets, burst };

# Regional clusters and cloud hosts

Start at `/workshops/junior/shared-machine`. Measure the trailer once, then change **Slots per Pod** on the FFmpeg panel to 4. The first encode finishes at 6.004 seconds, including startup and handoff. The next goal gives ten artists the same ten units of hardware. Try a single ten-unit Pod, then ten one-unit replicas. Only the second arrangement gets all ten files back by 12 seconds. Both cost 6.20 credits.

## Mission and free play

Select a Pod for workload controls, the radio mast for an inventory, a host for capacity, or a fiber terminal for routing. **Cluster settings** offers keyboard access. The white handle resizes a host. Painted outlines mark individual allocations. Each receiver faces skyward until it connects, then turns toward the control mast. The mast sends a pulse for placement and receives a return signal for readiness. A broken beam marks an outage.

Each chapter in `cluster-profiles.ts` defines available edits for all its goals. The focus map selects the first object to inspect. Test each reference solution through the same permission check used for editor changes and reloads.

**Open in free play** creates a separate ungraded design for this goal with all tools unlocked. Resume it from the mission, or use **Reset from mission** to copy the latest mission layout. Older unrestricted saves remain recoverable through **Restore original**. Free play keeps the same demand and incidents.

## Reading the floor

- One rectangle is one host. In free play, drag any whole number of tiles using **Hosts → Owned host** for amber markings or **Cloud host** for blue markings and a contract stencil. Use **Place in free space** for keyboard or touch placement.
- Right-drag its corner receiver to the control plane, or use **Connect**. A disconnected host can run software set to **Run on** that machine. Joining moves that software under cluster control. Click the control plane to edit workloads.
- One tile bundles CPU and memory. Every Pod needs all its units on the same host. Tiles show the allocation, so the renderer can rearrange them freely without changing a Pod’s identity. A logging sidecar shares the Pod and needs another tile. A per-host agent needs one allocation per eligible host.
- **Require host** and **Require pool** constrain the scheduler. A toleration grants permission on a dedicated host. Spreading and preferring owned or cloud capacity are preferences. The Overview shows the first Pending Pod’s reasons on each candidate host.
- **Regions** controls public routing, private circuits and managed spending. Each platform has a separate public fiber and room for one control plane. Free play supports up to four regions. Public traffic can use a standalone machine.
- Editing restarts practice. **Measure** runs the same demand from zero. Drafts and goal completion use the chapter playthrough. A volume preserves data during a run, including through Pod replacement. Starting a fresh measurement also starts a fresh database.

## Use cases and sources

The [Kubernetes workload overview](https://kubernetes.io/docs/concepts/workloads/) informed the controller choices. These are the checks for each case. The observations below come from passing designs played through the editor. The [challenge profiles](../../app/src/lib/campaign/infrastructure.ts) define the exact targets.

| Use case and reference | Playable exercise | Evidence |
| --- | --- | --- |
| [Pod resource allocation](https://kubernetes.io/docs/concepts/workloads/pods/) | The shared machine | One urgent trailer vs ten parallel previews on the same machine |
| [Service endpoints](https://kubernetes.io/docs/concepts/services-networking/service/) and [topology spread](https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/) | Keep three running | 96.9% on time through host loss and 97.2% through a zone outage |
| [Volume lifetime](https://kubernetes.io/docs/concepts/storage/volumes/) | Where did the data go? | Read seat 17 after a process restart, a Pod deletion and a same-zone writer move |
| [Horizontal Pod autoscaling](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/) and [node autoscaling](https://kubernetes.io/docs/concepts/cluster-administration/node-autoscaling/) | Opening night | Scheduled nodes cover 99.9% of a predictable sale. Reactive scaling covers 78.5% of a different, unexpected burst |
| [Taints and tolerations](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/) and [sidecars](https://kubernetes.io/docs/concepts/workloads/pods/sidecar-containers/) | The overnight render farm | A GPU Job completes six cuts. A CronJob produces four exports while a DaemonSet logs 3,400 replies |
| [Rolling Deployments](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) | Release day | Spare capacity allows 1,400 replies from the updated image. A separate weighted canary receives 200 out of 2,000 replies |
| [Public failover](https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-types.html) | The second region | Two standalone sites, a regional failure and a private API call. An interrupted WAN carries 958 crossings with 91.5% on time |
| [Hybrid nodes](https://docs.aws.amazon.com/eks/latest/userguide/hybrid-nodes-overview.html), [purchasing options](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/instance-purchasing-options.html) and [managed Pods](https://docs.aws.amazon.com/eks/latest/userguide/fargate.html) | The hybrid migration | Combine owned capacity with a committed rental to finish eight files with all web replies on time for 6.28 credits |

## Adding a scenario

Use [plan.ts](../../app/src/lib/game/infrastructure/plan.ts) for the editable `Infrastructure` and the immutable `Demand`. `host` creates a joined host and `workload` sets image defaults. Give regions, machines and workloads distinct IDs. For example, the following plan runs ten concurrent encodes.

```ts
import { host, workload, type Infrastructure } from '$lib/game/infrastructure/plan';
import { InfrastructureRun } from '$lib/game/infrastructure/runtime';

const plan: Infrastructure = {
	regions: [{ id: 'West', weight: 100, managed: 0, control: { x: 3, y: 3 } }],
	hosts: [host('H1', 'West', { x: 7, y: 1, width: 5, height: 2 })],
	workloads: [{ ...workload('cut', 'West', 'ffmpeg'), replicas: 10 }],
	links: [],
	routing: 'weighted',
	ttl: 1,
};
const run = new InfrastructureRun(plan, {
	duration: 12,
	jobs: [{ service: 'video', count: 10, workMs: 10000, at: 1 }],
});
run.advanceTo(12000);
const result = run.snapshot();
```

For a new campaign goal, add the starter, demand, targets, story, lesson and experiment to `clusterChapters`. Use the shared scorer and editor. Supply arrivals in seconds, deadlines and job work in milliseconds. Give a wave a `via` requirement to check an internal dependency. Name a remote service `East/edition`. Use `West/A` for a zone fault and `West>East` for a link fault. Crashes and deletions fire once at their start. Other faults apply from `at` up to `until`.

For an existing model, mount `InfrastructureRuntime` on the model’s Engine with one-second intervals. Forward `open`, `handle` and `close` and roll traffic once in the parent. The integration test demonstrates unrelated events and packet flow on one clock. Ordinary factory boards can also supply `Board.infrastructure` and `Machine.region` to enforce regional private links in Connections and WebTransport. Existing local boards keep their local transit. Fixed racks retain separate CPU and memory requests, and calendar scenarios retain hourly accounting.

## Simulation assumptions

The floor simulates Node.js, FFmpeg, PostgreSQL and OpenTelemetry using service lanes, a finite broker, connection pools and stored records. It runs no external processes. There are up to four regions, 64 hosts and 40 workload groups per design. A single-writer PostgreSQL group can retain a 1,000-record zonal disk. Database replication across zones or regions is outside this model.

Each service rotates requests through 60 caller groups. Within a group, a fresh answer is valid from issue until just before expiry. The [shared cache](../../app/src/lib/factory/dns-cache.ts) allows for the rounding gap between a scheduled request time and the sum of issue time and lifetime. A cache hit can select an unreachable entrance. That read fails at the caller. Expiry waits for the next read. Resolution itself consumes no simulated time, lane or rent.

The [regional network](../../app/src/lib/game/infrastructure/regions.ts) can report the service, group, issue, expiry, destination and public access decision at dispatch. A visit carries that same observation through completion, even if another group finishes first. [Address replay](../../app/src/lib/pallet/works/address-trace.ts) follows those observations and delivered results independently of the sampled receipt list. A public address grants no guarantee of Pod capacity, private connectivity or a timely reply. See [Mission relay](scripts/mission-relay.md#follow-a-cached-address).

The scheduler reconciles once per simulated second. Pods start in one second. Image v3 fails readiness. A rolling update tries one extra Pod at a time. The game’s gateway weights groups, then rotates ready endpoints. A worker handles one file at a time and divides its work duration by the square root of its requested units. Each region has its own 1,000-place queue. Interrupted deliveries can retry up to five attempts, and only the current attempt can finish the job. The default private circuit serializes up to 200 packets/s per direction and adds 40 ms each way.

Prices are fictional. The short measurement contracts below are separate from calendar rates. Profiles can override unit rates in hundredths of a credit per second through `Demand.prices`.

| Capacity | Credits per unit per started second | Billing rule |
| --- | ---: | --- |
| Owned | 0.01 | Plus 0.50 per unit up front |
| On-demand | 0.08 | Billed during startup and while ready |
| Spot | 0.03 | Billed like on-demand and subject to reclamation |
| Committed | 0.05 | Billed throughout the run, including shortages |
| Reserved | 0.08 | Billed throughout the run and protected against supply shortages |
| Managed | 0.12 | Only requested units up to the regional credit cap |

GPU hosts double equipment and running charges. A persistent disk adds 0.02 credits per second once created. Private circuits cost one credit each plus a configurable price per crossing. Crossing between owned and rented hosts adds 8 ms and 0.001 credits per leg. Idle cost is already included in the running bill.

The campaign tests checked a failing starter, a passing alternative and identical results under stepped replay for every goal. The engine tests covered allocation, replacement, retries, routing, spending and shared-clock behavior.

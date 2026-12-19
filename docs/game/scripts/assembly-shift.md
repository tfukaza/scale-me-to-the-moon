# Assembly shift

*Junior · Can we ship a pathfinder quickly without leaving the fleet behind?*

You run the package line at Moonrise. Each rocket needs a digital kit of five parts. The same Assembler program runs in every container. A Pod here holds one copy of that program. Each takes a whole kit, works on it and returns a finished package. Kubernetes has one machine, H1, with ten slots for these Pods.

Open [Assembly shift](http://localhost:5173/campaign?chapter=assembly-shift). Drag across Assembler to request copies, then across H1 to size each worker. For larger controls, tap either machine and choose a number. Amber stamps on Assembler are Pods waiting for room. Cartons on RabbitMQ are kits waiting for a worker.

Tap a carton to follow it. Tap the sorter to cycle through waiting orders, or use **Customers** to select a pilot and follow their kit. **Queue**, **Pickup** and **Due** jump to arrival, the start of work and the promise. Play the name to watch the trip. Changing the worker count keeps that kit selected, even when it lands on a different worker.

When a kit waited for a busy Pod, **After Rae** (or another crew’s name) takes you to the last instant before that crew frees the Pod. Choose **Cable** to catch the next kit on its way from RabbitMQ to the host. At the result, compare the queue time with the previous run.

Follow the two cables to H1. The blue line brings kits from RabbitMQ. The green line connects the Assembler control to H1 for Pod placement. Which machine should have the paper receipt when Rae’s kit is ready?

## One urgent launch

The pathfinder arrives at 1 second. Its crew needs the package by 6.1 seconds. A single slot takes ten seconds. Four slots working together take five. Drag on Assembler to request more Pods. Drag on H1 to give each Pod more slots. Which change affects a kit already in one worker’s hands?

Compare Rae's press at the deadline with its final state. The bed keeps the paper receipt until another kit arrives. Mint means on time. Coral means late. A carton still on the press at closing has no receipt.

## Ten launches

The fleet now needs ten kits at once. The crews can wait until 12 seconds. Predict how many of your workers will actually fit on H1, then watch the gaps between pickups. Two Pods that need four slots each leave two free. Can those slots run a third copy?

A wide worker can finish first and still leave most of the fleet waiting.

## A pair of departures

Four kits arrive together at 1 second. The lead crew needs one by 6.1 seconds. All four must be ready by 12 seconds. Keep the ten slots. What does the first deadline rule out? Which workers can take another job before close?

Look at the first receipt and the number of packages returned. One describes the speed of a single job. The other includes how often workers could take another kit.

## The late convoy

The pathfinder comes in alone at 1 second. Its crew has until 8.1 seconds. The other four crews will arrive at 7 seconds and all five must be ready by 15 seconds. Before changing anything, count how many workers will be free when the convoy arrives.

The spare time before the convoy cannot be spent on kits that have yet to arrive. The useful split depends on when orders arrive and how much work can run in parallel. Think of crews exporting a film. One export may benefit from more CPU, while independent exports can occupy separate workers.

## Implementation and evidence

The shared infrastructure engine owns placement, FIFO dispatch, the cable crossing and service. [ClusterJobs](../../../app/src/lib/pallet/works/assembly-orders.ts) observes those events and associates a pilot, submission and deadline with each order. It compares the delivered contents with the manifest. Its local ready signal settles the visit. A reservation alone never does. A retry retains the original ID. [AssemblyTrace](../../../app/src/lib/pallet/works/assembly-trace.ts) follows those same marks on the platform. Each stroke shows progress through one service interval. The five parts cannot be divided between Pods.

At seed 7143, the first receipt with four slots is 6,004 ms. Ten single-slot Pods finish ten at 11,004 ms and miss the leader's tighter deadline. For four packages, two workers with four or five slots each can meet both promises. In the convoy either layout delivers three. Five two-slot workers deliver all five and the first arrives at 8,076 ms. Requesting more copies than fit can also pass when enough start.

The [interview framework](https://sysdesign.engineeringdeepdive.com/playbooks/interview-framework/) informed the follow-up about load shape. Kubernetes describes [Pods with one or several containers](https://kubernetes.io/docs/concepts/workloads/pods/) and [resource requests used for scheduling](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/). One worker per Pod, indivisible jobs and diminishing returns for extra slots are properties of this game’s application. The scenario makes no universal speedup claim.

### Platform playtest

In a fresh Chromium campaign I carried each passing installation into the next goal. The numbers below give requested Pods × slots per Pod.

| Goal | First attempt | Passing change |
| --- | --- | --- |
| One urgent launch | Both 1 × 1 and 10 × 1 delivered at 11,004 ms | 1 × 4 delivered at 6,004 ms |
| Ten launches | 1 × 4 finished two kits. Raising the request to 10 × 4 finished four | 10 × 1 finished ten |
| A pair of departures | 10 × 1 missed the first departure at 11,004 ms | 2 × 4 shipped the first at 6,004 ms and all four before closing |
| The late convoy | 2 × 4 shipped three of five | 5 × 2 shipped all five, with the first at 8,076 ms |

![Ten requested Pods on the Assembler. Two four-slot Pods work on H1. Kai is one of eight kits waiting on RabbitMQ.](../art/assembly-queue.webp)

At 3,000 ms, two spare slots cannot hold a third four-slot Pod. Pick Kai's carton. At 6,004 ms the first two kits ship and the next two leave RabbitMQ. During the four milliseconds on the cable, six kits wait, two move and two have shipped. At [6,500 ms](../art/assembly-press.webp), Kai's kit has spent 5,004 ms waiting for a Pod, 4 ms on the wire and 492 ms under the die. **Customers** shows the full 5,500 ms wait. The [earlier floor recording](../recordings/assembly-shift.mp4) shows these workloads before the controls moved onto the platform.

### Why keep these four goals?

Across 25 settings per goal, 15, 1, 8 and 2 met the promises respectively. The architecture that passed each stage in the table missed the next. In the third goal two five-slot workers are another win. One ten-slot worker returns the leader at 4,167 ms but only three of four by closing. In the convoy, four two-slot workers leave Bo queued until 8,076 ms. Work begins at 8,080 and falls **152 ms short**. A fifth worker starts Bo earlier. Ten requested copies also pass with five still pending.

At seeds 7143 and 17, relabeling the installation, reversing the goal list and changing only grading thresholds preserved the measured work. Compared 100 Campaign starts and 25 shared-host builds with the previous results. Scores, costs and timings held. The correction was to Rae's personal deadline and the replay's choice of which missed visit to open. A second workload bound three-piece book orders to the same queue. Two simultaneous orders by Nori stayed distinct. An interruption at 2,000 ms released the worker after 996 of 2,400 ms, returned the original order to the queue and produced one receipt at 5,404 ms. A dispatch at 2,998 ms with a 3,000 ms cutoff stayed in transit.

### Where the kit finishes

On the Service floor, a local completion once flashed the controller’s green jack. The installation now declares its placement and pickup cables independently of deliveries. The journal records the result on the worker’s own host. [WorkerTrace](../../../app/src/lib/pallet/works/worker-trace.ts) matches the delivery ID, original request and actual finish time to the press that stamped the receipt.

On desktop and phone, Rae’s four-slot press still held the kit at 6,003.9 ms. At 6,004 ms the mint receipt appeared on H1 and the controller stayed quiet. **Trace box** returned to that tick with the same five parts. With two four-slot workers at the third goal, only the next two pickups lit the broker line at 6,006 ms. With ten one-slot workers the four receipts appeared together at 11,004 ms. Rae’s was coral and the other three were mint.

Across 250 runs of the four goals and the shared rack with seeds 7143 and 17, all 618 completions stayed on the host. The remaining 482 orders had no completed receipt. Client results, visits, queue depths, timings and grades matched the previous run. Two simultaneous three-piece book orders on a rented host also survived an interruption at 2,000 ms. After the host rebooted both were picked up again at 7,000 ms and stamped on their replacement workers at 9,404 ms. Rewinding a tenth of a millisecond removed both receipts.

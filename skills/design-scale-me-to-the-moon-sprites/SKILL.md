---
name: design-scale-me-to-the-moon-sprites
description: Design, model, animate, bake, optimize and review Scale Me to the Moon world sprites. Use for modular machines, vertical and horizontal expansion, add-ons, configuration-specific idle, work and overload animations, shared smoke and fire effects, platforms, cables, packet crates, pixel grid alignment, layered sprites, occlusion, z-fighting and sprite palette masks. Covers the Lunar Industrial Three.js to dithered 2D workflow.
---

# Scale Me to the Moon sprite direction

## Top priority — shared entity identity

Use the same platform tiles and fiber modem in every level. Draw the public connection with `app/src/lib/floor/buildings/modem.ts` and the crane with `app/src/lib/floor/buildings/lunar-crane.ts`. Reuse the Node.js platform and its modular sockets wherever the player programs a service. Size the camera for the arm and its two strands. Keep internal benches without public traffic internal.

**Check the catalog (`app/src/lib/game/placeables/catalog.ts`) and the registered sheets (`app/src/lib/floor/buildings/machine-sprites.ts`) before adding or changing any entity or sprite.** Inspect its variants, poses, source and existing use. Reuse the original. Register missing equipment alongside the change and verify it on two floors of the playable game.

Read the first directive in `AGENTS.md` on one entity, one visual identity and one simulation. Identify the physical entity before drawing it. Find the existing model and reuse its atlas, pose lookup, footprint, mount, ports, occlusion and depth on every floor. Extend that source when a state is missing. Never substitute artwork because a level, caption, viewport or cluster size changed. Compare a single unit and a crowded row in the actual game on desktop and phone. Keep the Node.js programming deck accessible as service copies multiply.

Use the shared cable pulse painter for transmitted data. Keep parts and pallets on machines and belts. Trace the actual payload along the physical jacket with measured timing, including cutoffs and simultaneous departures. An address-only query carries no answer. The returning light and the delivered part must agree even if the copy is stale.


Work from the game repository root. Read `AGENTS.md` and `tools/art/lunar/README.md`. Identify the requested surface. Review art in the playable game at `/campaign`. Check the actual consumers before changing release art.

## One set of sprites

Use the desktop sprite set on every phone and tablet. Keep the same atlas, frame, pose, pivot, cable anchors and depth ordering for the same state. Never select a shorter machine, alternate moon or icon by viewport or device density. Zoom the world together on the shared physical pixel grid. At the one-pixel minimum reframe or reflow. Check the same pose and hit targets after resizing and rotating at fractional device density.

## Grid scale and Node.js modules

Keep the orthographic workshop axes. Align objects to the grid and orient their geometry along those axes, including pallets and parts. Rotate the whole model in world space to follow the route. Avoid camera-facing hardware. A pallet, packet box or part occupies half a tile along each axis. Its native contact diamond is 24×14 pixels at the current projection. Height may extend above it.

A standard Node.js module fills one tile. An edge Call or SQL module fills a row of three tiles. Mount adjacent modules edge to edge. Model the belt, roller bed, actuator, controls and casing as a complete machine with its own mechanical action. Bake the stationary base and each independently moving part as separate sprites at the same pivot and orientation. Derive their visible pixels from the assembled 3D machine, including surfaces revealed during motion. Use a small visibility patch where two parts occlude one another. Never paste generic machinery onto a finished module. Keep the travelling payload separate.

Sample all active requests at the same replay time. One Call can lower a new ticket while another rises on the middle table. Each belt and the Filter gate can move on its own. Use measured admission and release to decide which ticket owns each part. Check simultaneous movements against the complete model and scrub backward across pickup and release. Check a handoff in both directions, including the instant when the load is centered on the seam. See `tools/art/lunar/module-grid.js` and `grid-cargo.js`.

## Show the shared rules in motion

Follow “Every puzzle uses the same rules” in `AGENTS.md`. Drive every gameplay pose and handoff from the shared simulation’s measured events, state and clock. A waiting job stays queued until a worker takes it. A pending Pod occupies no host slot until the scheduler places it. Never use a scenario ID, goal number or expected solution to stage a pickup, outage, success or failure.

If a visual needs an unrecorded transition, expose it once in the shared engine and render that evidence across all workloads. Check the same transition on another board or with unrelated inputs. Keep illustrative motion confined to clearly separate art previews.

## Start with the machine's job

Use RabbitMQ as the visual benchmark. Inspect its idle, intake and dispatch poses in the gallery and watch its unlabeled dithered sprite on Dispatch desk. For a new machine, choose the recognizable silhouette, the verb it performs on a packet and how a player can spot that action when zoomed out. Prototype one machine and its payload before extending a new direction across a family.

- Build compact industrial clockwork with restrained Art Deco geometry. Use the technology's identity to shape working parts where relevant. RabbitMQ has pneumatic ears and an interchangeable conveyor. PostgreSQL's elephant moves a record with its trunk. Node.js runs a carousel around a hexagonal spindle. Celery's C frame holds a stamp. SQLite's feather is the working pen. Leave generic infrastructure free of invented logos.
- Choose a distinct, slightly muted enamel color related to the technology. Use cooler iron, pewter, nickel, ceramic, paper and timber for functional contrast. Reserve brighter colors for activity, tape and small status cues. Avoid uniform yellow, decorative brass rings, oversized controls, comical overhangs and glowing mechanical eyes.
- Model original 3D geometry and materials in the offline Three.js workshop. Spend detail on the source, including moving internals. Texture maps can be procedural or generated when useful. Preserve forms, lighting and relief through reduction. Keep Three.js out of the game's runtime.

### Give each building its real job

Sketch two paths before modeling. Follow a request to the machine that answers it and back. Separately follow instructions that configure or schedule that machine. Give the two paths different contacts, hardware actions and timing. A Kubernetes controller can issue a Pod placement on an empty floor. During steady traffic the ready Pods can keep answering with the controller still. Never draw a customer packet passing through a scheduler, registry, DNS server or metrics collector just because it helped set up or observe the route. A DNS query, for instance, has its own trip and answer.

Use a fixed crossing time for each logical link. A longer drawing covers more pixels between the same two timestamps. Sample the recorded departure and arrival. Stop interrupted packets at the fraction actually travelled.

At game zoom, hide the inspector and follow the cables in both directions. Check a scale-up with no payload, a busy fleet with no placements and a failure where one path still works. Verify the observed actors against the shared trace. Fix a false stop in the route or replay before polishing the sprite.

### Make the packet path part of every building

- At 1× a player must be able to point to the arrival, the part doing work and the departure or retained result, with the inspector closed. Design the housing around that path before adding the shell. Recess the intake, guides and return in the casting. A lift needs a well, a supported load and a front lip shared with the machine. Avoid an extra elevator, belt or waiting pile attached to an otherwise finished sprite.
- Make the machine stop where the data stops. A waiting parcel can hold the lift at the sill, raise a stop against the rollers or lock the capstan. Keep the same seal, support and queue position until actual release. A missed admission breaks apart outside that contact. It cannot dislodge the parked parcel. Never confuse a busy processor with a full queue, an outage or a rejected request.
- Give simultaneous operations separate, registered positions where the simulation distinguishes them. When a chamber samples a larger batch, show the other occupied slots in the hardware and keep a stable representative through its stroke. Avoid replacing a moving parcel with the most recent arrival. Let the same service span drive both halves of a single load, including an initial acceptance step.
- Choose the exit that matches the result. A lookup can come back empty, an accepted save returns a receipt, an object store keeps a committed box and a log reader takes a copy while the original stays put. Give a local result and a forwarded request visibly different routes when their observed destinations differ. No decorative departures. Inspect a continuous arrival, a wait followed by release, a rejected neighbor and a rewind across pickup on the actual desktop floor. Compare the chamber examples.

## Contrast, fine detail and depth

- **Set a simple silhouette beside a dense working area.** RabbitMQ pairs a broad enamel head and two upright ears with the exposed press, crank and rear air tank. Let the eye find the technology first, then the mechanism doing the work. Concentrate the tightest shapes, strongest light against shadow and most movement around that mechanism. Leave enough uninterrupted paint to separate it from the rest of the machine.
- **Check every visible face, especially the shadow side.** Give large covers thickness, a fine seam, corner bolts or a small group of vent slits. Route thin pipes between fittings and show how they attach. Use the seeded wear in `clockwork.js` for fixed scoring and local grime. Choose details that belong to each panel. The modem's side louvers should read as a group even when individual screws only resolve up close.
- **Show what is inside.** Cut an opening in the housing. Give it a near lip, a darker inner wall and a mechanism set back far enough for the lip to hide part of it. Follow the load from axle to linkage to tool. Sink gears into bearings and run pistons through sleeves. Use overlap, cast shadows and moving parts passing behind the case to show depth. Avoid decorative gears stuck onto a solid wall.
- **Use motion to reveal construction.** Compare Celery's recessed crank as the press descends and PostgreSQL's ear sockets as the slides extend. Check idle, halfway and full travel from the game camera. At native size and far zoom the outline, opening and action should remain distinct. If dithering erases a vent or fills a recess, adjust its spacing, depth or edge light in 3D before adding more marks.

## One grid across the whole game

Every layer shares one pixel size **and origin**, including scenery, stars, moon, platform seams, machine layers, animated frames, cables, optical pulses, crates and effects. Use `app/src/lib/floor/camera/pixel-density.ts` and `--art-unit`. At a given zoom an art pixel covers the same integer number of physical pixels on both axes everywhere. Snap projected origins, animation offsets and camera motion to that grid. Apply zoom once across the world. Disable smoothing and use nearest-neighbor sampling.

**Register footprints to the deck.** Use `app/src/lib/floor/camera/deck-grid.ts` for the projected origin and ground contact. One tile advances (±24, 14) art pixels. One half tile advances (±12, 7). The across and down half steps must have equal parity. Snap the base, jacks and cable bends on that lattice. Project the height of a deck, arm or lift only after placing its footprint. Derive its sockets, click areas and moving parts from that registration. Test whole banks after resizing. Keep shared rows level and vertical stacks on one centerline.

**Never rotate, skew, stretch or independently scale a finished sprite.** Rotate the model about its real pivot and bake every required angle, including turning crates, wheels and tilted tools. Model size changes before rasterization or select a native variant at the target resolution. Do not use CSS transforms, canvas rotation, fractional scaling, mirroring a lit view, or pixelated filtering to simulate a missing pose. Compare the baked tipping sequence in `models.js` and the carousel's 3D yaw in `guestbook.js`.

## Design a modular family before modeling

**Cover every supported configuration and its behavior.** Read the actual equipment definitions, profiles, upgrade limits and simulation snapshots. Make a compact table of valid combinations for the machine being designed. For each combination record the parts installed, their anchors, the event that drives each mechanism and the payload's route in and out. Include combinations such as each server height with and without SQLite. Revisit this table whenever a setting is added.

- Separate fixed infrastructure, repeatable sections, working assemblies and optional modules. Define the joins in model coordinates before detailing. Give each module a mounting surface, clearances, connections and a way for work to reach and leave it. A detached module should leave a finished machine.
- Grow vertically with repeated floors under a moving head, horizontally with bays between end caps or linked units on the allowed grid, or by attaching a sidecar like SQLite. Use the footprint the game actually reserves. Keep the base datum, sockets and existing mounts registered. Project the full offset from that datum once for each moving part. Never enlarge existing pixels to represent capacity.
- Map every legal combination to a composition and a motion sequence. Share geometry and poses when two settings look and behave alike. A change in routing, eligibility, concurrency or processing order may need a different mechanism even when the footprint stays the same. Avoid a silent fallback to a default animation that tells the wrong story.

- Draw the actual input and output paths for each configuration. A source pickup, a choice between destinations, a broadcast and a merge have different motions. Clone can accept a tray and read saved stock while emitting only one result. Use independently registered fittings for changing selectors, feed jaws and contacts. Animate each from its own recorded event.
- For vertical scaling, repeat the complete configuration and local connections. The player edits the top floor. Cap unused lower sockets, give each floor its own measured activity and dim the whole stack on a host outage. Test that the upper deck and braces clear a second simultaneous load on the floor below.
- **Keep Node.js recognizable across campaigns.** Use the same modular deck open and closed. Compose additional rows or columns from the existing deck and sockets when the player resizes it. Share the registered castings from `app/src/lib/floor/deck/grid-floor.ts` across every platform. Use the catalog's `modules` for a module's facts and `app/src/lib/game/resources/module-grid.ts` for real contacts. Keep capacity and scheduling separate from the platform footprint.

## Ground contact and depth

- **Anchor weight at the feet.** Use a tight ambient occlusion (AO) mask where a pedestal meets the deck, under the sill and in recessed joints. Let it fall away over a few native pixels. Check the contact at both tips and halfway along both front edges. A broad plate can completely cover a smaller mask. Four registered sections of the contact sheet follow the wider Node.js footprint. Their alpha never doubles. Reserve an open center only when the base covers it in every state.
- **Let the upper storey cast shade.** Follow the actual underside of the upper deck across each column. Darken the machinery just under the overhang, gradually admitting light toward the exposed lower lip. Leave the editable deck fully lit. Preserve color differences between jobs. The Node.js example in `app/src/lib/floor/deck/tier-shadow.ts` uses a cool tint between 37% and 5% opacity over one storey. The visible beds are around 20% darker than their partners above.
- **Mask the receiver.** Compose the lower layer in a reusable native buffer. Apply the falloff with `source-atop` so open air, background tiles, fiber and neighboring buildings remain clear. Cache the mask by atlas or geometry. Avoid per-frame pixel reads, CSS shadows, full-screen gradients and blurred rectangles. A compact repeated rail can use one pre-shaded sheet. Preserve gate signals, queue contents and counters.
- **Keep steel opaque when power fails.** Dim the assembled machine once. Reducing the opacity of each layer separately lets the rear cable show through solid metal and darkens the joints twice. The crank and tray finish drawing over the rack before the tint is applied. Draw that result at full opacity and restore the caller’s settings. Compare Three platforms at 5,999 and 6,001 ms with a cable behind the stack. Check that the silhouette still hides the cable and the open gaps still show it. Repeat at maximum height with the crank extended.
- **Check what the light teaches.** Compare the same area of a single, stacked, offline and active machine on desktop and phone. Follow a pallet at 1× on the lower floor. Inspect a gap between supports for dark halos, and check that the exposed edge is brighter than the recess. Recheck after a tier is removed. Compare matching beds and the front rim on the live canvas.

## Fit and registration

- Register foundations and moving parts through `WorkshopCamera`. Attach each part with `atOffset(parent, u, v, z)`. Use tiles for the deck axes and native art pixels for height. Supply `camera.sprites` with a stable ID, position, footprint and optional pivot. Its back-to-front order and snapped anchors should drive both paint and hit targets. Split interlocking surfaces into independent pieces or masks.

- Keep a named attachment point for each socket, hinge and load handoff relative to its parent. Check which surface covers each overlap and which object receives a click through an opening. Record difficult cases in the workshop world-space plan so another artist can reproduce the overlap.

- Draw selection, hover, focus, removal and valid placement marks on the same native canvas as the machine. Use the floor's 24 by 14 projection and the mount or foundation origin. Draw the rear corners behind the housing and keep the front corners visible. On a stack, mark the editable deck or the exact observed worker. Use transparent hit targets. Reserve rectangular outlines for screen controls and pop-ups. Inspect a joint, an independent bay, an offline machine and a moved foundation at fractional desktop scale.
- Use the role of the equipment to choose the foundation. Node.js starts at 4×4 (192×112 native pixels). Register its live footprint from the grid dimensions. Celery uses a 4×4 platform. A dedicated Blender or FFmpeg task has a 2×2 base (96×56). Share the working head and native poses between the task and its mounted version. A combined encoder and archive needs room for both racks. Source the deck, jacks, ghost, label clearance, hit targets and corner marks from the same registered size in the catalog. Confirm the physical wall and jack line up in a moved build as well as at home.
- Show CPU speed in the working stroke. Extra floors copy the whole installed tool set and accept parallel work on one host. Keep each lower tool visible under graduated shade. Leave the deck clear for edits and frame the maximum stack before starting play.
- Size other foundations to the mechanism and its reserved floor space. Use a rectangular or stepped footprint when it makes the flow clearer. Leave clearance for lifts, queue rails, sockets and optional modules. Avoid a second apron and decorative orange dots. Model cable jackets, connectors and glass cores. Route a narrow traveling highlight through the projected core to a real socket.
- Reuse the orthographic camera, lighting, materials and helpers in `tools/art/lunar/`. Helpers generally take (x, z, elevation) with Y up. One tile spans about 34 model units and projects to a 24×14 art-pixel step. The current 160×160 cells use origin (80, 110). Read `rise`, projected mount offsets and paths from the generated manifest. Change anchors at their 3D source in `infrastructure.js`.
- Check `stackTiers` and the level mapping in `app/src/lib/floor/buildings/machine-sprites.ts`. Support every real tier, currently 1 through 4. Round once per tier or bay. Accumulating rounded increments introduces drift.
- Share a moving head across static tiers where occlusion permits, as in Node.js. Use distinct bakes when geometry or shadows cross layers, as with the elephant's variable-length trunk. Clip-on modules such as SQLite get their own registered layer. Check the highest point, widest pose, shadow and neighbors at every tier.

## Keep cargo independent of machinery

- Use the same sheet, painter, registration and runtime color masks for every physical item wherever it appears. One silhouette per actual shape. A separate native size is appropriate for a genuinely smaller carrier that must fit another aperture.
- A machine pose contains its hardware. Keep every moving item, including a waiting or ejected load, on its own layer between the housing and its lip. The machine supplies the mount and any occlusion mask. An empty idle machine must contain no printed cargo. Use an actual item on a temporary copy for clearance checks. Keep payload identity and revision through a wait, copy, handoff or rejection. A completed transformation can attach an independent marking to the same item.
- Give every physical item the soft black edge from `tools/art/lunar/cargo-outline.mjs` before trimming the native sprite. Leave two art pixels of room. Use the item mask when its mount is visible. Preserve holes, separate key colors and the contact point. Do not tint the edge, count it as solid stock in clearance tests, apply it twice to a label, or blur the world canvas. Check both rim strengths on the floor and inspect at one display pixel per art pixel. Include fully raised and folded or lowered positions.
- A corridor or group of connectors can carry up to six fibers per grid pitch. Keep the full single-fiber jacket on every lane, including bends and splits. Pack parallel runs on shared supports with a dark seam between the jackets. Use the same sprite sheet and programmatic tint on a single cable and in a bundle. Check the middle and both outer fibers at one and six strands on a populated floor. Verify crossings at the installed lane positions, including a rear pulse under both edges of a wide bank. Keep the signal, break ends and impact at the same local depth as their own strand. A passive switch organizes leads without adding a simulated hop.

## Split a sprite where an object passes through it

Trace the nearest visible surface at the inlet, work position, shared seam and outlet. If the load must cover the bed while passing behind a jaw or rim, bake separate registered sprites. Give the pieces the same camera, origin, crop, lighting and pose. Keep hidden geometry as a depth mask where it should occlude another layer. Split a moving arm again, or bake a pose-specific mask, if it crosses the load's plane during the stroke.

For adjacent Node.js tools, paint both rear shells and beds, then the actual parcels in depth order, then the near lips and moving heads. Let adjoining housings touch or overlap at the seam. Continue a recessed graphite bed, transverse steel rollers and a thin nickel lift rim through the joint. Keep the roller spacing and rail width visually consistent across machines. Check that no strip of deck shows through a working pair. Preserve separate inlets for parallel workers. The outlet and the next inlet own one shared position. Draw the crossing parcel once. Keep the path inside each tool so its sockets meet by placement. Use fiber between buildings. See `app/src/lib/floor/deck/grid-floor.ts` and `app/src/lib/floor/deck/grid-motion.ts`.

Check two different failures separately.

- **Wrong overlap in the game.** Pause where the parcel touches the housing. Check that a parcel pixel covers the bed and a lip or jaw hides the correct part of the parcel. Repeat with a backlog, both axes and a moving neighbor. Scrub backward over the join to catch missing or doubled loads.
- **Z-fighting in the source.** Inspect the raw render before dithering. Where coincident faces compete for depth, remove duplicate surfaces, inset a fitting or give the parts physical clearance. Recheck adjacent poses and change the draw order of opaque meshes to expose unresolved ties. Keep anchors fixed and avoid arbitrary screen-space nudges.

### Check the handoff in the running game

Compare an isolated load with Celery at 1×. Watch the edge of the box as it crosses the lip. Sample at the shared recorder cadence, including the frames immediately after pickup and before release. A lift with many baked poses can still skip the entire visible portion of its stroke in a single frame. Budget motion by the projected distance the cargo travels. Check a revised carton with its taller seal and a shallow empty pallet.

Repeat with a second launch, a waiter already at the outlet and a rapid burst. Keep permanent hardware on the machine between visits. A queued outbound copy should emerge from the dispatch jaw and clear before its successor rises. Keep customer input and replica dispatch separate. For short reservations, adjust the shared replay mapping. Hold simulation times, data publication and receipts fixed. A repeating stroke for rapid identical hits must stop at a miss, eviction or change of revision. See the desktop close-ups.

1. At 1×, follow a single recorded request from the incoming fiber through the tool to the outgoing pulse. Capture consecutive frames before, during and after arrival, pickup, contact with the next tool and exit. Include a partly hidden load at each open port. If a whole box appears or vanishes on the exposed bed, check the endpoints of the stroke. Raise or lower it through a registered opening behind the lip. Preserve its native size, tape and orientation.
2. At the shared contact, sample one pixel where the load covers the rear bed and a second where a front arm covers the load. Compare with the same pixels of the individual sprites. The load should cross the joint once without diving into either lift. Check both diagonals with a full carton and an empty tray. On **Two owners**, the first successful Filter → Router save enters at 4 ms, reaches the joint at 7.25 ms and leaves at 9 ms.
3. Repeat with overlapping work and a backlog. Freeze as the bottom tray moves out. The waiting tray above it must stay visible, then settle by the departing tray's thickness. Check the same load immediately before and after service begins. A tray already waiting on the surface should slide in from that spot. Test an idle neighbor, a busy neighbor and both floors of a stack.
4. Scrub backward through each boundary and return to the same timestamp. Compare the machine crop pixel for pixel. Check 1× again after a pause and after resizing, including a phone at fractional device density. Reduced motion should hold one readable pose per occupied chamber.

For Node.js run `node tools/art/lunar/bake-platform.mjs --verify` to sweep the cargo silhouette through the baked poses. Run `npm test` from `app/` to check projection and ordering. Watch arrival, occlusion, exit and pickup on the actual deck and check physical pixels at the joint after resizing.

## Animate at 30 fps from one clock

**Every sprite shows a new picture on every 30 fps frame in which its motion crosses an art pixel, at 1×.** This holds for every sprite, whatever its size and however fast or slowly it moves: a belt tread, a lift, a gate, a building's work loop, the crane, a ship in the sky. Never hold a pose by a timer, and never stretch a short strip over a long motion.

- **Bake enough poses.** A strip has at least one pose for each frame its motion lasts at 1×, or one for each art pixel the part travels when that is fewer. One frame at 1× is a third of a simulated millisecond (`app/src/lib/ui/animation-rate.json`, `app/src/lib/game/pace.ts`), so a 4 ms module action lasts 12 frames and needs 12 poses. A building's work and overload loops have 16. A belt's tread has a pose for each frame it takes to run one repeat of its pattern.
- **Draw from one clock, the playhead.** Everything in the world reads the same simulated moment: trays, moving hardware, cable light, the crane, the sky. Pause freezes all of it and 4× plays all of it four times faster. Only window chrome (hover, drag) reads real time. Never start a timer for a building, and never advance a sprite by one pose for each screen refresh.
- **Take the timing from the simulation.** The engine records when each action starts and ends: on a server platform a module's travel and work, each divided by the platform's CPU speed; between buildings a link's fixed latency. A pose is a function of that record and the playhead. Never guess a duration in a painter.
- **Compute a pose in one place.** Use `app/src/lib/floor/animation/clip.ts`: `strokePose` for an action with a recorded start and end, `loopPose` and `phasePose` for a mechanism that cycles, `slidePx` for a part that only translates. Bakes write each strip's pose count to its manifest, so no painter hard-codes one.
- **Several loads at once.** A mechanism serves one load at a time and each part's stroke comes from the tray that drives it. Two trays on one module drive different parts. Check a platform with trays on every module.
- **A faster playback skips poses and a slower one repeats them.** That is correct. A missed refresh skips the unseen poses as well. At reduced motion, keep the signal and suppress the travel.

Check it. `npm test` from `app/` holds every platform strip to the catalog's module times and samples a recorded run frame by frame. Then count the changes in a cropped working area over consecutive frames at 1× in the playable game, on desktop and phone, after a pause and after a resume. A picture that repeats while its part is still moving is a defect: add poses and bake again.

## Give every building three readable states

For every supported configuration, record the idle motion, each work action, the overload signal, the parts that show strain and their effect anchors in the configuration table. Share poses across configurations wherever the mechanisms agree.

- **Idle.** Give the machine a quiet, intermittent loop even with no traffic. Let a pressure regulator breathe, RabbitMQ's ears settle or the crane's jib gently rise and fall. Reserve packet handling and full tool strokes for actual work.
- **Working.** Exaggerate the mechanism that performs the operation. RabbitMQ's ears pump on intake, and the installed conveyor determines where a crate drops on dispatch. Keep simultaneous operations legible.
- **Overworked.** Bake mechanical distress into the machine's 3D poses. Let gears rattle against their teeth, pistons recoil and individual panels vibrate apart to expose dark gaps and moving internals. Follow the strain through the assembly. PostgreSQL's ear slides might judder on retraction or Celery's stamp might rebound in its guides. At the extreme, shake the whole upper assembly violently while the foundation and cable sockets stay fixed.

Keep the current operation and payload position continuous as strain rises or subsides. A jammed mechanism can shudder in place. Never restart a stroke, drop a crate or imply a successful transfer just because the load changed.

## Layer smoke and fire over the mechanism

Use the simulation's pressure signal. Healthy high throughput can stay in the working state. Where only a boolean overload flag exists, use the **Overloaded** treatment when set. Use the full range below when the simulation reports severity. Keep thresholds and pressure history in the simulation.

| Severity | Machine motion | Shared effects |
| --- | --- | --- |
| Strained | Localized rattling and slight panel movement | Occasional small puffs of steam |
| Overloaded | Pronounced shaking and seams opening under pressure | Sustained smoke escaping from vents and gaps |
| Critical | Violent shuddering through the housing | Tall, dark plumes and intermittent flames at the source |

- Bake independent, native-size steam, smoke and flame variations into a shared effects atlas. Increase emission frequency, select taller plumes or activate additional outlets as strain rises. Reuse these sprites across machines, heights and add-ons.
- Author anchors at actual vents, exhausts and seams in the model. Export their projected positions with the pose and tier offsets. Snap each emission to the moving outlet on the shared grid. Let released smoke rise independently. Keep flames attached. On recovery, stop new emissions and let existing smoke dissipate.
- Use a bounded pool and deterministic variation keyed to the machine and shared playhead. Freeze both layers on pause and reproduce them on replay. For reduced motion, hold a recognizable distress pose with a visible panel gap and static smoke cue.

## Animate the transfer

Trace a payload from arrival to its actual destination. Identify its support in each pose, including handoffs. Follow the fiber through the foot of the machine into its own working mechanism. A capstan, gripper, roller bed or recessed lift should fit the machine's job. Keep the object supported or in deliberate free fall. Clip it behind the actual lip, maintain contact with the pallet and expose enough travel to see a partial entry and exit. Avoid popping, teleporting, weightless turns and gears spinning without a load.

Exaggerate the main action with anticipation, a readable extended pose and recovery. Keep joints connected, rods sliding in sleeves and sliders clear of nearby parts. Preserve continuous idle endpoints. Use a second cue besides color, such as PostgreSQL extending the viewer's left ear to write and right ear to read.

For RabbitMQ, keep crates in arrival order. FIFO feeds the oldest crate into the end chute. When jobs can leave out of order, lift the same chassis over a continuous recessed rim. Open the support under the selected crate at its recorded slot, let it fall behind the lip, then close the gap. Nearby crates must keep their identities. Use the broker's recorded departures even when several workers take jobs together. Never infer selection from a tape color or a change in depth. Handle immediate handoffs, delayed jobs and overflow without inventing a visible departure.

Drive poses from the existing clock, service and traffic snapshots. A visual fall may overlap an outgoing pulse. Keep counts, ordering, timing and outcomes in the shared simulation. Never add a scene timer or advance simulation in the painter.

### Give moving parts weight

Start with the load and the point that stops it. Let a loaded lift gather speed, brake as it reaches the stop and settle into its guides. A Celery die can compress its spring on contact. A feeder can give a small kick when a heavy carton seats. A lighter empty pallet should barely disturb the same mechanism. Choose one clear reaction per action.

- **Use a short, damped jolt.** At 30 fps try a two-pixel overshoot in the direction of travel, one pixel back toward the stop, then a one-pixel rebound and rest. Keep the reaction within four to six frames. Try a smaller one-pixel shiver on a latch or gauge when a press closes. Quiet moments make the next impact readable. Skip the rebound when the next handoff would cut it short.
- **Keep the force local.** Move the supported carton and its shoe together. Let a spring, pointer or hinged cover react a frame later. Keep the floor, feet, fixed casing, jacks, cables, neighbors and camera planted. Bake the moving surfaces with their real guides and pivots. Preserve the registered opening and the occlusion of the near lip at both extremes.
- **Tie the impulse to contact.** Derive every pose from the shared playhead and the actual pickup, stop or release. Suppress the shake for reduced motion. Never use random per-frame jitter. A steady machine under load should read differently from a fault or sustained overload.
- **Review at game size.** Watch an idle interval, an empty return, a full load and two closely spaced jobs. Pause on the impact, step back and inspect it again. The reaction must settle without a sliding base, a second apparent delivery or a wandering tape mark.

## Budget the baked art

- Treat pallets, request slips, boxes, loose parts and assembled products as shared cargo. Give each physical shape one native sprite and one contact point per genuine size and view. A building owns its jaws, lift, shutter, clamp, port and the path through them. Carry the same sprite through those layers. Clip it against the actual rim or a registered occlusion mask. Keep the payload out of machine animation sheets, including partly submerged poses.
- For small cargo on dark rollers, bake a thin, near-black edge with a soft second pixel using `tools/art/lunar/cargo-outline.mjs`. Apply it once to the visible assembly after rasterization and before trimming. For loose parts, supply a load-only silhouette so the piston stays clean. Exclude paint masks, templates and empty wells. Preserve the original mount, stroke and lift travel by measuring the solid body separately from the outline. Check a fully loaded dock for a nose touching the exhaust ahead of it, then inspect the same piece in the press, controls and delivery tray.
- Express color in code. Reuse `app/src/lib/floor/buildings/cargo.ts`, `app/src/lib/floor/buildings/cargo-colors.ts` and the shared rocket frames. Separate the die-cut or geometric identity from the color of tape, seal, lamp or cone. A new swatch should change palette data alone. Never bake a product of colors × machine poses × stock versions. Check the default and alternate finishes through pickup, a shared seam, storage and return. Compare alpha, identical metal pixels, contact point and the non-color cue at 1×.
- Bake one geometry and pose set per genuine size, direction or occlusion change. For color-only variants tag the changeable material, render a registered grayscale lighting mask with the same depth, pose and shadows, and tint only that region. Give independently colored parts separate mask channels. Preserve alpha, wood, fasteners and wear. Never select tape by searching the final picture for similar RGB colors.
- Follow `clockwork.js`, `models.js` and `bake-release.mjs` in `tools/art/lunar`. Cache bounded variants at load time. Crop empty borders and export the adjusted anchor. Avoid per-frame image readbacks, allocations, palette scans and duplicated full rows per color. Check decoded texture area as well as file bytes.
- Render at high resolution, downsample to the shared grid, reduce to the palette and apply stable ordered dithering. Keep row names, rest column, frame count and offsets synchronized. Rebuild a generated image and its frame table together.

## Release sprites

- Review the shipped machine sheets on at least two playable floors. Use the crane for deck-edge modems.
- Follow `tools/art/lunar/README.md` and `release-catalog.mjs` for offline generation. Register shared bodies and exact tier spacing in `app/src/lib/floor/buildings/machine-families.json`. Package a row each for a machine at rest, at work and overloaded: one rest pose, and 16 poses to each loop. Separate longer or configuration-specific actions into reusable layers like the broker gates, intake strokes and elevator heads.
- Use the same camera, wear, palette reduction and stable dithering for orbital craft, scenario miniatures and compact fittings. Bake their native sizes and all moving angles. Decorative craft use instrument sweeps and moving joints during flight. Do not invent workload or failure signals for them. Respect pause and reduced motion.

## Review before delivery

1. From `tools/art/lunar` use `npm ci` and `npx playwright install chromium --only-shell` if needed. After a source change run the bake script for each sheet it feeds (`node bake-module-grid.mjs`, `node bake-release.mjs`, and so on; the README lists them), then the same script with `--verify` to check the exported asset. `python3 tools/art/stack_machines.py` bakes the Trigger, Cron and Pgpool sheets. From `app` run `npm test`, `npm run check` and the production build for integration changes.
2. Exercise each configuration through idle, repeated work, overload escalation and recovery. Change load mid-transfer. Check joins, extreme sizes, simultaneous actions and each payload path, including an urgent crate between two routine crates when a worker becomes free. Verify pause, replay and reduced motion.
3. Compare a high-resolution still with Raw, Flat and Dither on the board. With labels off at normal and far zoom, distinguish all three states even with effects hidden. Restore effects and overload several neighbors together. Check that plumes originate at the right openings, clear on recovery and leave machines, packets and connections readable.
4. Capture desktop and phone screenshots in motion, after resize and at fractional DPR. Inspect a physical-pixel crop across a seam. Edges on each axis should share one residue modulo the physical art-pixel width. Check for jitter, holes, clipping, mismatched pixels, overlapping neighbors and color leaking outside masks.
5. Show a short motion sample or the playable preview, identify the changed surfaces and report checks and any remaining limits. Keep the approved reference intact unless the task changes it.

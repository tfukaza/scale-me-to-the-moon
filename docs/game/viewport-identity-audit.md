# Viewport identity audit

## Result

A pilot moving from a phone to a desktop should recognize the machine, its load and its ports. The camera can reveal more of the yard, and cable bends can change when equipment moves. The same fitted machine in the same state should retain its native silhouette and moving parts.

Two older workshop views lost native detail at small sizes. Both fixes are in the display layer. They leave the simulation, workload, saved layout and grades untouched.

| View | What went wrong | Change and evidence |
| --- | --- | --- |
| [Regional platforms](../../app/src/lib/factory/RegionFloor.svelte) | A compact camera halved the finished image to 312 × 205, then enlarged it. The radio layer had its own reduction. The cable, rail and building pixels disappeared even when a whole native frame fit. | Draw once at native resolution. Use the same whole physical pixel pitch for the plate, signals and scrolling sky. At 375 × 667 with DPR 2, West differed from the desktop by 33,847 pixels on Shared machine and 28,225 on Second region. Afterward all 255,840 source pixels matched in each comparison, also at 390 × 844 with DPR 2.625. |
| [Workshop map](../../app/src/lib/factory/Map.svelte) | Fit could squeeze a wide deck below one device pixel per art pixel. At 720 × 360 with DPR 1.5 this yielded about 0.393 on Auction night. | Keep a minimum of one physical pixel and frame the installed network on short displays. Auction night, Marketplace and Worker recovery opened at 2, zoomed out to 1 and returned to 2. Rotation and inspection retained whole steps. Very narrow displays can require a pan or scroll. |

## Shared platform and modem pass

We checked the artwork drawn on 377 routes at 1366 × 768 DPR 1.25 and 390 × 844 DPR 2.625. The repeat production pass opened all 377 pairs without retries. The same 366 pairs drew the shared deck atlas. Of those, 334 pairs drew the same public modem. The other 32 had job sources or local equipment, with no public entrance in the opening view. Eleven planning views had no physical floor. No alternate crane sheet, client tower or scaled modem appeared in the completed pairs.

Sky prints also passed a screen-pixel comparison at those sizes and 320 × 640 DPR 2. Base, zoom, motion, resize, recenter and template views kept integer blocks of one to three device pixels. All exposed samples on paused views matched the native canvas. A seek from 4,367 to 4,370 ms changed the frame and rewinding restored it exactly. This checks those frames and viewports. It does not certify every gesture or load.

The repeat with the read clip checked all 29 gallery poses on each host, 13 template poses and eight clip settings at both sizes. [Dark archive](scripts/sky-prints.md#watch-a-replacement-warm-up) followed the same replacement and two reads on both, plus 320 × 640 and 375 × 667. The selected socket stays centered when zooming. In [Keep three running](art/region-fiber-clear.webp), the control caption clears the fiber bed and mast by at least four CSS pixels. Both still open their own controls after a resize.

In Sky prints at 568 × 320 and 667 × 375, the camera reserves a side column for play and inspection. At 320 × 568, 320 × 640 and 375 × 667 the zoom tools sit beside the cable gap and the title reveals the save buttons. Touch play went from 280 missed opens to 280 delivered, traced the receipt and kept the cable for 266 deliveries in the next shift. The same asset sheets and pointer projection were used throughout.

On the [254-host installation](art/pod-clip-fleet.webp), the right-hand readings could cover the loading bed. The header now uses the registered bounds of the crane’s entire sweep. When it would overlap and there is room on the left, the readings sit beside the brief. Checked after centering and resizing to 1366, 1440, 1550, 1620, 1780 and 1920 px wide. At the one-pixel limit some southern sockets can still require a pan. A second production pass over the 21 affected and neighboring route pairs found the same platform and modem everywhere.

The legacy studies at `/preview/pallet-yard` and `/preview/factory-art` are outside the playing routes. Keep them out of new gameplay and recordings.

## Active views

| Entry | What can change with the viewport | What stays shared |
| --- | --- | --- |
| Tutorial, Campaign service decks, Practice and Eclipse relay | [The floor layout](../../app/src/lib/pallet/works/floor.ts) moves platforms, switches wide rows to taller arrangements and reroutes endpoints. | The fitted equipment and cargo still come from the same sprite sheets. A different wall can require a different face of a jack. |
| [Node.js roof](../../app/src/lib/pallet/works/ProgramFloor.svelte), [Pod deck](../../app/src/lib/pallet/works/ClusterDeck.svelte), owner map and calendar | Tools and captions can move beside or below the board. The whole deck can zoom. | The roof uses one grid painter. Pod fittings and disk mounts follow the installed hardware, independent of screen width. A service view and an inspection view show different information at either size. |
| Moonshot and Sky prints | The host array moves relative to the dock. [Sky prints](../../app/src/lib/shipyard/Shipyard.svelte) pans and fits the deployed footprint. | [The shared host painter](../../app/src/lib/pallet/works/scale-host.ts) selects a 48 × 48 frame from the API or renderer sheet according to hardware, lease and measured state. The same API sheet appears in both games. |
| Older workshop chapter links and the news tutorial | The camera frames the relevant machines. Region labels can shorten to K8s. Calendar-only chapters use a planning UI. | The map, regional deck and calendar retain their own renderers on both devices. Live traffic can switch an idle sprite to a working lift or overload state at different times. |
| Title, sky and controls | [The title camera](../../app/src/lib/factory/pixel-density.ts) picks a native wordmark size and crops the composition. Buttons, labels and hints adapt to available space. | Reduced motion can still the moon and hide orbiting decorations independently of viewport width. These preferences do not select different gameplay equipment. |

## Evidence and repeat procedure

- In fresh Chromium sessions on the development server, compare a 390 × 844 touch viewport at DPR 2.625 with a 1366 × 768 pointer viewport at DPR 1.25. Use matching reduced motion preferences and a fresh save on each direct link.
- Open all 95 Campaign goals, 20 Tutorial lessons, 116 Practice boards, their 24 extra shifts and Eclipse relay. Record the actual image URLs and source rectangles passed to canvas drawing, including offscreen canvases, at entry and after seeking the replay slider where available. Compare the draw dimensions with the native source dimensions. For each displayed game canvas, multiply its CSS width by the device pixel ratio and divide by the backing width. The result should be a whole number. The pairs agreed on machine art. Reflow changed deck tile patterns, connector orientations and some clipped strips at the modem.
- Also open the title, the news tutorial and all 119 workloads across the 56 older workshop chapters. Repeat comparisons of active workshops with the browser clock advancing in matched steps to distinguish a busy animation from a different machine. This covers 377 distinct URLs across both groups. One Practice page exceeded the initial seven-second readiness check and passed on a fresh attempt.
- For the pixel comparison, open `/workshops/junior/shared-machine` and `/workshops/senior/second-region?workload=regional-failover`. Compare the idle West canvas inside its 624 × 410 native bounds. Exclude transparent padding used to align the CSS box.
- On both regional examples, hide labels, zoom in, scroll West into view and press Simulate with ordinary motion. Capture device-pixel screenshots at rest, near 2 seconds and after reducing width by 32 and height by 43 CSS pixels. The 1366, 375 and 390 layouts each had one consistent grid across the sky and equipment at all three stops. The eighteen captures contained 1,515,151 visible 2 × 2 blocks on Shared machine and 1,330,390 on Second region after excluding controls and boundary margins. Testing the four possible pixel origins gave one grid per capture on which every block was uniform.

## Limits

On a 390 × 844 phone at DPR 2.625 the workshop's width aligns inward to 384 CSS pixels. The editable Launch replays roof uses two rows of full-size equipment at that width. Its shared feed sits beside the roof and the two encoder branches follow the outside aisles. Both desktop and phone seat those branches in visible S3 loading sockets. A reviewer could trace each route with the labels hidden. [Portrait floor recording](recordings/portrait-platform-fit.mp4) · [Archive loading contacts](recordings/s3-loading-contacts.mp4)

Equipment bays and cable aisles draw the same tile atlas on desktop and phone. The allocation stencil is limited to the registered footprint. Verified the exposed S3 edge and the two arrivals at 390 and 430 px. Eclipse relay keeps a wider bank and uses horizontal scrolling to reach the outside encoders. [Equipment bays playtest](art-playtest-loop.md#2026-12-18--leave-open-space-between-equipment-bays)

The comparison samples opening builds and selected replay states in Chromium. It does not certify every possible installation, hidden layer, animated frame, renderer fallback, screen density or browser. Release-disabled standalone levels, the sandbox, archived code and design previews were outside the release route sweep. Native pixel equality was tested on the two regional examples. Whole-screen equality would be inappropriate where the layout changes.

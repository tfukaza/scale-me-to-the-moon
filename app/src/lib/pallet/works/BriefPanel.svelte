<script lang="ts">
	import type { Snippet } from 'svelte';
	import { deliveryTime } from './delivery-time';
	import PromiseStrip from './PromiseStrip.svelte';
	import TargetMeter from './TargetMeter.svelte';
	import PixelIcon from '$lib/factory/PixelIcon.svelte';
	import StreamStrip from './StreamStrip.svelte';
	import { streamReading } from './stream-trace';
	import FleetStrip from './FleetStrip.svelte';
	import { hour } from '../../game/resources/portfolio';
	import { closedHour } from './fleet-trace';
	import { hourLabel } from './calendar-replay';
	import ScaleStrip from './ScaleStrip.svelte';
	import JobStrip from './JobStrip.svelte';
	import AddressStrip from './AddressStrip.svelte';
	import RecipeTrace from './RecipeTrace.svelte';
	import { amount, evidence, goalText, measure, missed, outcome, passes, timestamp } from '$lib/pallet/works/playback';
	import type { AssemblyWindow } from './assembly-trace';
	import type { sitePlan } from './construction';
	import type { DispatchWindow } from './dispatch-trace';
	import type { FleetPanel } from './fleet-comparison';
	import type { JobTrack } from './job-trace';
	import type { poolReplay } from './pool-replay';
	import type { ReadWindow } from './read-trace';
	import type { StreamTicket } from './stream-trace';
	import type { Lesson } from './tutorial';
	import type { UplinkTrip } from './uplink-trace';
	import type { PaceClock } from '$lib/game/pace';
	import type { Joint } from '$lib/game/packet-mark';
	import type { Inspection, RequestSlip } from '$lib/game/resources/order';
	import type { Visit } from '$lib/pallet/works/address-trace';
	import type { Cohort } from '$lib/pallet/works/calendar-replay';
	import type { Shift } from '$lib/pallet/works/catalog';
	import type { FleetComparison } from '$lib/pallet/works/fleet-comparison';
	import type { ForecastTrace } from '$lib/pallet/works/fleet-trace';
	import type { JobStep } from '$lib/pallet/works/job-trace';
	import type { Playback } from '$lib/pallet/works/playback';
	import type { ProductionTicket } from '$lib/pallet/works/production-trace';
	import type { Check, Mark, OrderCard, Receipt, Socket } from '$lib/pallet/works/types';

	let {
		verdict,
		addressVisit,
		at,
		base,
		bill,
		campaign,
		card,
		carry,
		check,
		clock,
		deckOpen,
		delivery,
		deliveryMiss,
		description,
		details,
		diskNote,
		dispatchFocus,
		dispatchNote,
		displayed,
		dropped,
		earlier,
		editing,
		editSteps,
		end,
		fault,
		field,
		fleetChange,
		fleetHour,
		floor,
		followed,
		followingJob,
		forecast,
		height,
		hint,
		hourly,
		incident,
		input,
		inspectedStage,
		inspecting,
		items,
		jobStep,
		jobVisit,
		joint,
		journey,
		keyedTable,
		kitFocus,
		kitNote,
		later,
		lesson,
		logEntry,
		magnify,
		newRoute,
		nextChange,
		nextPair,
		nextStep,
		order,
		orderPage,
		pageCount,
		pairing,
		pairNote,
		pairStep,
		pending,
		pinnedRead,
		play,
		previous,
		previousPair,
		prevStep,
		productionJob,
		productionNote,
		readerFocus,
		readNote,
		readTrip,
		receipt,
		recipe,
		recipeStep,
		replies,
		replyLabel,
		request,
		requestLabel,
		restored,
		result,
		returnToMiss,
		running,
		savedRecipe,
		sharedRack,
		shift,
		showingOrder,
		showingResult,
		showTrace,
		site,
		soloReads,
		spare,
		stableVisit,
		stage,
		staleRoute,
		stamp,
		stepped,
		streamVisit,
		time,
		tracingAddress,
		track,
		trip,
		tripNote,
		tutorial,
		unit,
		viewingRows,
		watched,
		watchUntil,
		width,
		browseBox,
		focus,
		jump,
		open,
		openFleet,
		receipts,
		seek,
		selectForecast,
		targets,
		toggle,
		trackAddress,
		trackJob,
		trackStream,
		visit,
		visitStream,
		watchAddress,
		watchJob,
		watchPeak,
		watchScale,
		zoomPacket,
		brief = $bindable(),
		caseView = $bindable(),
		inside = $bindable(),
		inspected = $bindable(),
		saved = $bindable(),
		sheet = $bindable(),
	}: {
		verdict: Snippet;
		addressVisit: Visit | undefined;
		at: number;
		base: Shift;
		bill: { text: string; pad?: number | undefined; } | undefined;
		campaign: readonly Shift[] | undefined;
		card: OrderCard;
		carry: string;
		check: Check;
		clock: PaceClock;
		deckOpen: boolean;
		delivery: Mark | undefined;
		deliveryMiss: boolean | undefined;
		description: string | undefined;
		details: boolean;
		diskNote: string | undefined;
		dispatchFocus: DispatchWindow | undefined;
		dispatchNote: string | undefined;
		displayed: number | undefined;
		dropped: RequestSlip | undefined;
		earlier: number | undefined;
		editing: boolean;
		editSteps: number[];
		end: boolean;
		fault: Mark | undefined;
		field: HTMLDivElement;
		fleetChange: FleetComparison | undefined;
		fleetHour: Cohort | undefined;
		floor: ReturnType<typeof sitePlan>;
		followed: StreamTicket | undefined;
		followingJob: JobTrack | undefined;
		forecast: number;
		height: number;
		hint: string;
		hourly: Mark | undefined;
		incident: Mark;
		input: { label: string; text: string; order: Inspection; empty?: string | undefined; at?: number | undefined; } | undefined;
		inspectedStage: string | undefined;
		inspecting: boolean;
		items: string | undefined;
		jobStep: JobStep | undefined;
		jobVisit: Mark | undefined;
		joint: Joint | undefined;
		journey: boolean;
		keyedTable: Receipt['keyedTable'];
		kitFocus: AssemblyWindow | undefined;
		kitNote: string | undefined;
		later: number | undefined;
		lesson: Lesson | undefined;
		logEntry: string | undefined;
		magnify: boolean;
		newRoute: { size: number; label: string; } | undefined;
		nextChange: number | undefined;
		nextPair: number;
		nextStep: number | undefined;
		order: Inspection | undefined;
		orderPage: number;
		pageCount: number;
		pairing: boolean;
		pairNote: string | undefined;
		pairStep: number;
		pending: Mark | undefined;
		pinnedRead: string | undefined;
		play: Playback;
		previous: Receipt | undefined;
		previousPair: number | undefined;
		prevStep: number | undefined;
		productionJob: ProductionTicket | undefined;
		productionNote: string | undefined;
		readerFocus: ReadWindow | undefined;
		readNote: string | undefined;
		readTrip: string | undefined;
		receipt: Receipt;
		recipe: NonNullable<Mark['models']>['recipe'] | undefined;
		recipeStep: boolean | undefined;
		replies: readonly number[];
		replyLabel: string;
		request: RequestSlip | undefined;
		requestLabel: string | undefined;
		restored: boolean;
		result: boolean;
		returnToMiss: boolean;
		running: boolean;
		savedRecipe: NonNullable<Mark['models']>['recipe'] | undefined;
		sharedRack: boolean | undefined;
		shift: Shift;
		showingOrder: boolean;
		showingResult: boolean;
		showTrace: boolean;
		site: ReturnType<typeof poolReplay> | undefined;
		soloReads: boolean;
		spare: boolean;
		stableVisit: boolean;
		stage: string | undefined;
		staleRoute: Socket | undefined;
		stamp: Mark;
		stepped: boolean;
		streamVisit: StreamTicket | undefined;
		time: number;
		tracingAddress: boolean;
		track: ForecastTrace | undefined;
		trip: UplinkTrip | undefined;
		tripNote: string | undefined;
		tutorial: readonly Lesson[] | undefined;
		unit: number;
		viewingRows: boolean;
		watched: { logged: number; counted: number; pending: number; oldestPendingMs: number | undefined; stroke: number | undefined; processing: number; counter: boolean; connected: boolean; } | undefined;
		watchUntil: number;
		width: number;
		browseBox: (i: number) => void;
		focus: (i: number) => void;
		jump: (i: number) => void;
		open: (s: Shift, advancing?: boolean) => void;
		openFleet: (kind: FleetPanel, source?: HTMLElement | undefined) => void;
		receipts: () => void;
		seek: (t: number, index?: number | undefined, keepStream?: boolean, keepFocus?: boolean) => void;
		selectForecast: (index: number) => void;
		targets: () => void;
		toggle: () => void;
		trackAddress: () => void;
		trackJob: () => void;
		trackStream: (direction?: 1 | -1 | undefined) => void;
		visit: (pad: number, center?: boolean) => void;
		visitStream: (at: number) => void;
		watchAddress: (visit: Visit) => void;
		watchJob: () => void;
		watchPeak: () => void;
		watchScale: (from: number, until: number) => void;
		zoomPacket: () => void;
		brief: HTMLElement | undefined;
		caseView: HTMLCanvasElement | undefined;
		inside: boolean;
		inspected: boolean;
		saved: boolean;
		sheet: number;
	} = $props();
</script>

<div
	class="brief"
	class:watch={!!card.cargo && running}
	class:withCase={!!card.cargo}
	class:pairing
	class:magnify
	bind:this={brief}
>
	{#if site}
		<nav aria-label="Jump to room" class="rooms">
			{#each site.sections as section}
				{@const missing = time >= section.missedAt}
				<button onclick={() => visit(section.pads[0], true)} class:missed={missing}
					title={'Go to ' + section.name}>
					<span>{missing ? '×' : time >= site.last ? '✓' : ''}</span>{section.name}
				</button>
			{/each}
		</nav>
		{@const rent = receipt.checks.find((c) => c.bill)}
		{#if rent}<button class="rent" onclick={targets} class:missed={!passes(rent)}>
			{receipt.connected} online · ${rent.value} / ${rent.target}/hr
		</button>{/if}
	{:else if card.cargo}
		{#if !campaign || magnify}<div class="cutaway">
				<button
					class="enlarge"
					aria-label={magnify ? 'Reduce packet' : 'Enlarge packet'}
					aria-pressed={magnify}
					onclick={zoomPacket}
				>
					<canvas
						bind:this={caseView}
						{width}
						{height}
						style:width={width * unit + 'px'}
						style:height={height * unit + 'px'}
						aria-label={items || description || 'Requested parts'}
					></canvas>
				</button>
				<div class="stepper">
					<button
						disabled={track ? time < 2 * hour : (previousPair ?? earlier) === undefined}
						aria-label={track ? 'Previous hour' : play.steps.length ? 'Previous pair' : 'Previous box'}
						onclick={() => track ? seek(closedHour(time) - hour) : browseBox((previousPair ?? earlier)!)}>‹</button
					>
					<button onclick={zoomPacket} title={magnify ? 'Back to floor' : 'Inspect pallet'}
						>{readerFocus ? 'Read ' + (readerFocus.visit.index + 1) + ' · ' + timestamp(
							saved || !delivery ? readerFocus.visit.at : delivery.at
						) : track && hourly ? hourLabel(time) : joint
							? 'Pair ' + (pairStep + 1) + ' / ' + play.steps.length
							: editing
								? 'Edit · ' + timestamp(time)
								: displayed === undefined
									? card.cargo === 'order'
										? pending?.request
											? 'Order at ' + timestamp(pending.request.at)
											: 'Order'
										: 'Blueprint'
									: (viewingRows
											? 'Rows · '
											: saved
												? card.cargo === 'order'
													? 'Order · '
													: 'Saved · '
												: inspectedStage
													? inspectedStage + ' · '
													: showingResult
														? play.passed
															? 'Check at '
															: delivery?.slip?.late || !delivery?.slip?.complete
																? 'Miss at '
																: 'Trace at '
														: end && shift.level
															? 'Last · '
															: 'Box · ') + timestamp(input?.at ?? request?.at ?? receipt.marks[displayed].at)}
						<PixelIcon name={magnify ? 'Minimize' : 'Search'} size={14} /></button
					>
					<button
						disabled={track ? end : (delivery ? later : (nextPair ?? later)) === undefined}
						aria-label={track ? 'Next hour' : nextPair !== undefined && !delivery ? 'Next pair' : 'Next box'}
						onclick={() => track ? seek(closedHour(time) + hour) : browseBox(delivery ? later! : (nextPair ?? later)!)}>›</button
					>

				</div>
			</div>
		{/if}
		<div class="order" class:watchingJob={(followingJob || followed) && !magnify && !details}>
			{#if campaign && !magnify}
				<div class="ticket">
					<button class="target" onclick={targets} aria-label="Targets" title="Targets"
						aria-describedby={recipe ? 'recipe-times' : 'target-reading'}>
						{#if journey && !recipe && !result}
							<span class="brief-link"><PixelIcon name="Crosshair" size={18} />Goal details</span>
						{:else}<PixelIcon name="Crosshair" size={18} />{/if}
						{#if recipe}
							<span id="recipe-times" class="timings" class:reported={result}>
								{#each receipt.checks as c, i}
									{#if receipt.revision || c.unit === 'ms' || (result && !passes(c))}
										{#if result}
											{@const before = previous?.checks[i]}
											<span class:good={passes(c)} class:missed={!passes(c)} title={goalText(c)}>
												<span>{passes(c) ? '✓' : '×'} {c.name}</span>
												<span>
													{#if before}<span class="prior">{amount(before.value) + ' → '}</span>{/if}{measure(c)}
													{#if !passes(c)}{c.max ? ' > ' : ' < '}{measure(c, c.target)}{/if}
												</span>
											</span>
										{:else}
											<span>{goalText(c)}</span>
										{/if}
									{/if}
								{/each}
							</span>
						{:else if result}
							<span id="target-reading" class="reading" class:good={play.passed} class:missed={!play.passed}>
								<span class="verdict-icon" role="img" aria-label={play.passed ? 'Passed' : 'Failed'}><PixelIcon name={play.passed ? 'Check' : 'X'} size={18} /></span>
							{#if keyedTable}{receipt.checks.map(c => c.value + '/' + c.target + ' ' + c.name.toLowerCase()).join(' · ')}
							{:else}{outcome(check)}{/if}
								<TargetMeter {check} />
							</span>
						{:else}
							<span id="target-reading" class="promises">
								{#if !journey || dispatchFocus}
									<span>{dispatchFocus ? goalText(check) : card.promise ?? goalText(receipt.checks[0])}</span>
								{/if}
								{#if !journey && card.controls && receipt.checks[1]}
									<span>{goalText(receipt.checks[1])}</span>
								{/if}
							</span>
						{/if}
						{#if !recipe && receipt.checks.length > 1 && (result || details)}
							<span class="checks" aria-hidden="true">
								{#each receipt.checks as c}
									<span class:met={result && !c.unmeasured && passes(c)} class:short={result && !c.unmeasured && !passes(c)}></span>
								{/each}
							</span>
						{/if}
					</button>
				</div>
				{#if recipe}
					<RecipeTrace plan={savedRecipe ?? recipe} saved={!!savedRecipe} revision={receipt.revision} {time} />
				{/if}
				{#if bill && !followed && !receipt.calendar}
					<div class="ticket stamp">
						<button class="inspect missed" onclick={targets}
							>{bill.text}<PixelIcon name="Crosshair" size={16} /></button
						>
					</div>
				{:else if receipt.scale && !magnify}
					<ScaleStrip scale={receipt.scale} previous={previous?.scale} {time} {seek} watch={watchScale} {running} paused={!!watchUntil} />
				{:else if receipt.calendar && fleetChange && !magnify}
					<div class="ticket stamp">
						<FleetStrip calendar={receipt.calendar} {forecast} {selectForecast} {time} sample={fleetHour}
							next={nextChange} {seek} inspect={zoomPacket} watch={watchPeak} change={fleetChange} open={openFleet} />
					</div>
				{:else if followed && !magnify && !details}
					<div class="ticket stamp">
						<StreamStrip ticket={followed} ahead={play.waitingBehind(time)} {time} pads={card.pads} closeAt={receipt.duration}
							seek={visitStream} close={() => trackStream()} />
					</div>
				{:else if followingJob && !magnify && !details}
					<div class="ticket stamp jobWatch">
						<JobStrip track={followingJob} step={jobStep} {time} {seek} close={trackJob}
							watch={watchJob} {running} paused={!running && !!watchUntil} />
					</div>
				{:else if tracingAddress && addressVisit && !magnify && !details}
					<div class="ticket stamp addressWatch">
						<AddressStrip visit={addressVisit} {time} {running} {seek} pads={card.pads}
							watch={watchAddress} {toggle} paused={!running && !!watchUntil} close={trackAddress} />
					</div>
				{:else if running && play.addresses && !showTrace && !magnify}
					<div class="bladeHint">Drag a Pod left or right to change its count.</div>
				{:else if watched}
					<div class="ticket stamp">
						<button class="inspect" onclick={toggle}>
							{watched.processing ? watched.processing + ' in press' : watched.counted ? watched.counted + ' counted' : watched.logged + ' logged'} · {running ? 'Pause' : 'Resume'}
							<PixelIcon name={running ? 'Pause' : 'Play'} size={16} />
						</button>
					</div>
				{:else if showTrace || (running && stableVisit)}<div class="ticket stamp" class:addressTicket={!!play.addresses} class:liveVisit={!showTrace && !soloReads && !play.uplink && (!(play.production || play.pair) || deckOpen)}>
						<button
							aria-label="Previous box"
							disabled={earlier === undefined}
							onclick={() => readerFocus ? browseBox(earlier!) : jump(earlier!)}>‹</button
						>
						<button
							class="inspect"
							class:missed={!!fault || deliveryMiss || delivery?.routeFault?.kind === 'echo' ||
								(!!receipt.disks && stepped && stamp?.loss?.kind === 'refused')}
							onclick={zoomPacket}
							title={logEntry ? 'Inspect receipt' : 'Inspect pallet'}
						>
							{#if pinnedRead}
								{pinnedRead}
							{:else if dispatchNote}
								{dispatchNote}
							{:else if readTrip}
								{readTrip}
							{:else if streamVisit}
								{streamVisit.label} · {streamReading(streamVisit, time, card.pads)}
							{:else if tripNote && !logEntry}
								{tripNote}
							{:else if kitNote && !logEntry && (!play.assembly?.films || !fault || kitFocus)}
								{kitNote}
							{:else if fault}
								{#if soloReads && end && fault.at < time}{timestamp(fault.at) + ' · '}{/if}{evidence(fault)}
							{:else if logEntry || jobVisit}
								{logEntry ?? jobVisit?.text}
							{:else if diskNote}
								{diskNote}
							{:else if readNote && !end && !deliveryMiss}
								{readNote}
							{:else if pairNote && !end && !deliveryMiss}
								{pairNote}
							{:else if productionNote && !end && !deliveryMiss}
								{deckOpen ? play.production?.receiptNote(time) ?? productionNote : productionNote}
							{:else if delivery && (deliveryMiss || delivery.routeFault?.kind === 'echo')}
								{evidence(delivery)}
							{:else if (editing && !end) || recipeStep}
								{editing && receipt.revision && stamp.assembly ? 'Rebuild · ' : ''}{stamp.text}
							{:else if delivery?.models?.recipe?.unchanged}
								{evidence(delivery)}
							{:else if delivery?.deliverySummary}
								{delivery.deliverySummary}
							{:else if delivery?.handoff || (delivery?.stage === 'Stored' && delivery.op === 'drop' && delivery.input) ||
								(delivery?.stage === 'Ledger' && (delivery.contents === 'receipts' ||
								(delivery.request?.operation === 'Create' && delivery.request.object === 'Receipt' && delivery.slip)))}
								{delivery.text}
							{:else if delivery}
								{replyLabel} {deliveryTime(delivery, card.pads[delivery.pad].kind)}
							{:else}
								{requestLabel ?? 'Order'}
							{/if}
							<PixelIcon name="Search" size={16} />
						</button>
						<button aria-label="Next box" disabled={later === undefined} onclick={() => readerFocus ? browseBox(later!) : jump(later!)}
							>›</button
						>
						{#if staleRoute && showingResult}
							<button class="shelf-time" aria-label={'Compare shelves at ' + timestamp(incident.at)}
								title={'Compare shelves at ' + timestamp(incident.at)} onclick={() => jump(play.problem)}
								><PixelIcon name="Clock3" size={18} />{timestamp(incident.at)}</button>
						{/if}
						{#if details && (end || returnToMiss) && !play.passed && play.problem >= 0 && (!stepped || at !== play.problem)}
							<button data-trace onclick={() => {
								jump(play.problem);
								if (incident?.models?.edit && !magnify) zoomPacket();
							}} title="Trace the incident"
								>Trace</button
							>
						{/if}
						{#if at >= 0}
							<button onclick={receipts} aria-label="Receipts" title="Receipts"
								><PixelIcon name="Receipt" size={18} /></button
							>
						{/if}
					</div>
				{/if}
				{#if restored && carry && !time && !running && !trip}
					<small>{carry}</small>
				{/if}
				{#if hint && !lesson}<small>{hint}</small>
				{:else if newRoute}<small>{newRoute.size} crews · {newRoute.label}</small>
				{:else if sharedRack && !time && !running && !details}<small>{card.brief}</small>
				{:else if carry && !tutorial && !time && !running && !journey}<small>{carry}</small>
				{:else if details && !running && !journey}<small>{card.brief}</small>{/if}
			{:else}
				{#if !campaign}
					<button class="bench-target" onclick={targets} title="Open brief and targets">
						<PixelIcon name="Crosshair" size={18} />
						<span>Brief</span>
						{#if !end}
							{#if card.promise}<PromiseStrip promise={card.promise} />{:else}{goalText(check)}{/if}
						{/if}
					</button>
				{/if}
				{#if end}
					{#if !campaign}{@render verdict()}{/if}
					{#if receipt.review?.note && receipt.review.note !== description && (!receipt.review.onlyHere || receipt.review.box === delivery)}<small
							>{receipt.review.note}</small
						>{/if}
				{:else if campaign}<p>{card.brief}</p>{/if}
				{#if carry && !running && !time}<small>{carry}</small>{/if}
				{#if description}
					<strong class:stepNote={editing || !!joint}>{description}</strong>
				{:else if pairing}
					<strong class="stepNote">{stamp?.text ?? 'Reading the order'}</strong>
				{:else if card.cargo === 'parts'}
					<small>Open RabbitMQ or Node.js to choose which parts to copy.</small>
				{:else if card.cargo === 'order'}
					<small>Tap a machine marked + to fit parts. Run the line or step through the boxes.</small>
				{:else}
					<small>Each well tests one tank and nozzle. Step through them with the arrows.</small>
				{/if}
				{#if card.cargo === 'order'}
					<div class="row comparison" role="group" aria-label="Pallet view">
						{#if !delivery?.stage || delivery.request}<button
								class:chosen={showingOrder}
								aria-pressed={showingOrder}
								onclick={() => {
									if (running) seek(clock.playhead);
									inside = false;
									sheet = 0;
									saved = true;
								}}><PixelIcon name="FileText" size={14} />Order</button
							>{/if}
						{#if delivery?.input}<button
								data-input
								class:chosen={!!input}
								aria-pressed={!!input}
								onclick={() => {
									if (running) seek(clock.playhead);
									saved = false;
									inside = true;
									sheet = 0;
								}}><PixelIcon name="Clock3" size={14} />{delivery.input.label}</button
							>{/if}
						<button
							data-delivery
							class:chosen={!showingOrder && !input}
							disabled={!play.boxes.length || (!!productionJob && !delivery && !pending)}
							aria-pressed={!showingOrder && !input}
							onclick={() => {
								if (running) seek(clock.playhead);
								if (lesson && inside && (!returnToMiss || delivery === incident)) inspected = true;
								if (!delivery) jump(play.orderStop(pending));
								inside = false;
								sheet = 0;
								saved = false;
							}}><PixelIcon name="Boxes" size={14} />{stage ?? 'Delivery'}</button
						>
						{#if pageCount > 1}
							<button
								onclick={() => {
									if (running) seek(clock.playhead);
									sheet = (orderPage + 1) % pageCount;
								}}>Tray {orderPage + 1} / {pageCount} →</button
							>
						{/if}
						{#if showingResult}<button onclick={() => jump(play.resultStep(input))}>Trace box</button>{/if}
					</div>
					<small class="contents"
						>{#if !showingOrder && !input && stage === 'Save receipt' && items}Saved parts ·&nbsp;{/if}{items ||
							(request || dropped
								? 'Empty pallet'
								: input
									? (input.empty ?? 'References only')
									: order
										? showingOrder
											? 'No parts requested'
											: delivery?.stage === 'Ledger'
												? 'Empty ledger'
												: 'Empty tray'
										: 'Waiting for a delivery')}</small
					>
				{:else if play.steps.length}
					<div class="row comparison">
						<button onclick={() => focus(1)}>Fit marks</button>
						{#if delivery && play.problem >= 0}<button
								aria-label="Inspect joint"
								onclick={() => jump(play.problem)}>Trace joint</button
							>{/if}
						{#if delivery}<button onclick={() => jump(play.steps[0])}>Compare pairs</button>
						{:else}<button onclick={() => jump(replies[0])}>Delivery</button>{/if}
					</div>
					<small
						>{delivery
							? 'One light per attempted pair. A red cross means the two parts do not fit.'
							: card.sockets[0].toggles
								? 'Check the shape and the mint stripes. Each bank of three uses one tank.'
								: 'Each bank uses one tank. The nozzle changes from left to right.'}</small
					>
				{:else if editing}
					<div class="row comparison">
						<button disabled={prevStep === undefined} onclick={() => jump(prevStep!)}
							>Previous step</button
						>
						{#if nextStep !== undefined}<button onclick={() => jump(nextStep!)}>Next step</button
							>{:else}<button onclick={() => jump(later!)}>After edit</button>{/if}
					</div>
					<small>Green marks affected rows. {recipe ? 'One row costs 7 ms to save.' : 'Violet marks index work.'} Each fiber hop costs 4 ms.</small
					>
				{:else if card.cargo === 'models'}
					<div class="row comparison">
						{#if !spare}
						<button
							class:chosen={viewingRows && !inside}
							aria-pressed={viewingRows && !inside}
							onclick={() => {
								if (running) seek(clock.playhead);
								saved = true;
								inside = false;
							}}>{recipe ? 'Rocket plan' : 'Blueprint rows'}</button
						>
						{/if}
						{#if recipe}
							<button
								class:chosen={viewingRows && (inside || spare)}
								aria-pressed={viewingRows && (inside || spare)}
								onclick={() => {
									if (running) seek(clock.playhead);
									saved = inside = true;
								}}>Inside engine</button
							>
						{/if}
						<button
							class:chosen={!viewingRows}
							aria-pressed={!viewingRows}
							onclick={() => {
								if (running) seek(clock.playhead);
								if (!delivery) jump(play.boxes[0]);
								inside = saved = false;
							}}>Delivery</button
						>
						<button aria-label="Inspect edit" onclick={() => jump(editSteps[0])}>Trace edit</button>
					</div>
					<small
						>{viewingRows
							? recipe
								? (inside || spare ? 'Tank above nozzle.' : 'Cone above engine.') + ' A tag fetches a row by key.'
								: 'Blue lights show rows read. A tag links to the parts table.'
							: delivery?.models?.recipe && missed(delivery) ? evidence(delivery)
							: spare ? 'The repair shop ordered engines without cones.' : recipe ? 'Each lit well is a delivered rocket.' : 'Each lit well is a matching model. Compare the first and last deliveries.'}</small
					>
				{:else if card.cargo === 'parts'}
					<div class="row comparison">
						<button
							disabled={!delivery}
							class:chosen={!!delivery && saved}
							aria-pressed={saved}
							onclick={() => {
								if (running) seek(clock.playhead);
								saved = true;
							}}>Saved box</button
						>
						<button
							disabled={!delivery}
							class:chosen={!!delivery && !saved}
							aria-pressed={!saved}
							onclick={() => {
								if (running) seek(clock.playhead);
								saved = false;
							}}>Delivery</button
						>
					</div>
					<div class="legend">
						<span>● Master</span><span>●● Box</span>{#if card.pads.some((p) => p.kind === 'cache')}<span
								>●●● CDN</span
							>{/if}<span>{saved ? '× Old' : '× Missing or old'}</span>
					</div>{/if}
			{/if}
		</div>
	{:else if inspecting && stamp && floor.b.compact}
		<p>{stamp.text}</p>
		<button
			onclick={() => {
				seek(receipt.duration);
				field.nextElementSibling?.scrollIntoView({ block: 'nearest' });
			}}>Results</button
		>
	{:else}<p>{card.brief}</p>{/if}
	{#if shift.bonus && !campaign}<button onclick={() => open(base)}>Original load</button>{/if}
	{#if (campaign && magnify) || (!campaign && !card.cargo)}
		<button class="bench-target" onclick={targets} aria-label="Targets" title="Open brief and targets">
			<PixelIcon name="Crosshair" size={18} />
		</button>
	{/if}
</div>

<style>
	.bladeHint { display: none; }
	@media (max-width: 665px) {
		/* Two lines of receipt text must fit where the drag hint was.
		   Otherwise pausing moves the rack under the player's finger. */
		:global(.flight) .ticket.stamp.addressTicket .inspect {
			padding-block: 0;
			line-height: 16px;
			min-height: 36px;
		}
		.bladeHint {
			display: flex;
			align-items: center;
			min-height: 36px;
			color: var(--lunar-light);
			font: var(--game-label);
			line-height: 16px;
		}
	}
	.good {
		color: var(--lunar-mint);
	}
	.ticket button {
		min-height: 36px;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 7px;
	}
	.ticket {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	.ticket .target {
		background: transparent;
		border: 0;
		text-align: left;
		padding: 3px 0;
		font: var(--game-reading);
	}
	.promises,
	.timings {
		display: flex;
		flex-wrap: wrap;
		column-gap: 12px;
	}
	.timings {
		font: var(--game-label);
	}
	.timings.reported {
		display: grid;
		row-gap: 2px;
	}
	.timings.reported > span {
		display: flex;
		justify-content: space-between;
		gap: 6px;
		white-space: nowrap;
	}
	.timings .prior {
		color: var(--lunar-muted);
	}
	.ticket .target:has(.timings) {
		gap: 3px;
	}
	.checks {
		display: flex;
		gap: 3px;
		padding: 6px;
		border: 1px solid var(--lunar-edge);
	}
	.checks span {
		width: 6px;
		height: 6px;
		background: var(--lunar-edge);
	}
	.checks .met {
		background: var(--lunar-mint);
	}
	.checks .short {
		background: var(--lunar-coral);
	}
	.ticket .target:is(:hover, :focus-visible) .checks {
		border-color: currentColor;
	}
	:global(.flight .console) *:is(.ticket button:not(.inspect, .target), :global(.result button)) {
		border: 1px solid;
		border-color: var(--desktop-bevel);
	}
	:global(.flight .console) button:not(.lesson-list):hover { background-color: var(--lunar-inset); }
	:global(.flight .compact) .order { padding: 3px 6px 5px; box-sizing: border-box; }
	:global(.flight .compact) .brief.watch { background: transparent; }
	:global(.flight .compact) .checks { padding: 0; border: 0; }
	:global(.flight .compact) .checks .short { background: white; outline: 1px solid #222; outline-offset: -1px; }
	:global(.flight .compact) .checks .met { background: #222; }
	@media (min-width: 900px) {
		:global(.flight .compact) .ticket.stamp:has(.shelf-time) {
			width: 456px;
		}
		:global(.flight .compact) .ticket.stamp {
			position: absolute;
			left: calc(100% + var(--desktop-gap));
			top: -2px;
			box-sizing: border-box;
			width: 360px;
			padding: 3px;
			border: 2px solid;
			border-color: var(--desktop-bevel);
			background: var(--lunar-glass);
		}
	}
	:global(.flight) .ticket.stamp {
		flex-wrap: nowrap;
	}
	:global(.flight) .ticket.stamp button {
		padding-inline: 7px;
		min-width: 36px;
	}
	:global(.flight) .ticket.stamp button:not(.inspect) {
		flex-shrink: 0;
	}
	:global(.flight) .ticket.stamp .inspect {
		overflow-wrap: anywhere;
		border-color: transparent;
		background: transparent;
		text-align: left;
	}
	:global(.flight) .ticket.stamp .inspect:hover,
	:global(.flight) .ticket.stamp .inspect:focus-visible {
		border-color: currentColor;
	}
	:global(.flight) .ticket.stamp .inspect.missed {
		color: var(--lunar-coral);
	}
	.ticket.stamp button {
		padding: 4px 10px;
	}
	:global(.flight) .brief.watch {
		position: static;
	}
	@media (max-width: 740px) {
		:global(.flight) .brief .order {
			gap: 1px;
		}
		.ticket .target {
			font-size: 13px;
		}
		:global(.flight) .ticket.stamp {
			gap: 2px;
		}
		:global(.flight) .ticket.stamp .inspect {
			padding-inline: 2px;
			gap: 3px;
		}
		:global(.flight) .brief:not(.magnify) {
			gap: 1px;
			padding-block: 2px;
		}
	}
	.brief.watch {
		position: sticky;
		top: 0;
		z-index: 2;
		background: #0c151f;
	}
	.cutaway {
		display: grid;
		justify-items: center;
		gap: 3px;
	}
	.cutaway canvas {
		image-rendering: pixelated;
		display: block;
	}
	.cutaway .enlarge {
		padding: 0;
		border: 0;
		background: transparent;
		cursor: zoom-in;
	}
	.magnify .enlarge {
		cursor: zoom-out;
	}
	.stepper {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		align-items: center;
		gap: 4px;
	}
	.stepper button {
		font-size: 13px;
		padding: 6px 9px;
		min-width: 32px;
	}
	@media (max-width: 480px) {
		.stepper button {
			font-size: 11px;
			padding: 6px;
			min-width: 29px;
		}
	}
	@media (max-width: 740px) {
		.brief.watch.magnify {
			position: static;
		}
	}
	.order {
		display: grid;
		gap: 7px;
		flex: 1;
		min-width: 220px;
	}
	.order .stepNote {
		min-height: 2lh;
	}
	.order small {
		color: var(--lunar-muted);
	}
	.comparison button {
		font-size: 12px;
		padding: 5px 8px;
	}
	.legend {
		display: flex;
		gap: 10px;
		flex-wrap: wrap;
		font-size: 13px;
	}
	.legend span:first-child {
		color: #86d3ff;
	}
	.legend span:nth-child(2) {
		color: #82dbb2;
	}
	.legend span:nth-child(3) {
		color: #c0a5ff;
	}
	.legend span:last-child {
		color: #ff9980;
	}
	.brief.withCase {
		flex-wrap: wrap;
		column-gap: 18px;
	}
	.magnify .cutaway {
		width: 100%;
	}
	:global(.above) .brief {
		order: -2;
	}
	p {
		margin: 0;
	}
	.row,
	.brief {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.brief {
		justify-content: space-between;
	}
	button {
		font: var(--game-label);
		background: var(--lunar-raised);
		color: var(--lunar-light);
		border: 0;
		padding: 2px 5px;
	}
	button {
		cursor: pointer;
	}
	button:hover:enabled,
	button.chosen,
	button:focus-visible {
		border-color: var(--lunar-sand);
		color: var(--lunar-sand);
	}
	button:disabled {
		opacity: 0.48;
		cursor: default;
	}
	small {
		font: var(--game-label);
		color: var(--lunar-muted);
	}
	nav {
		display: flex;
		gap: 4px;
	}
	nav button {
		min-width: 36px;
	}
	.brief {
		padding: 10px 0;
	}
	.row {
		flex-wrap: wrap;
		gap: 6px;
	}
	strong {
		color: var(--lunar-sand);
		font-weight: 400;
	}
	:global(.workbench) .brief { gap: var(--ui-inset); padding: var(--ui-gap); }
	:global(.workbench) .brief.watch { position: static; background: inherit; }
	:global(.workbench) .order { gap: var(--ui-gap); min-width: 0; }
	:global(.workbench) .order .stepNote { min-height: 0; }
	:global(.workbench) *:is(.bench-target, .stepper button, .comparison button) {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: var(--ui-gap);
	}
	:global(.workbench) .bench-target { justify-self: start; text-align: left; }
	:global(.workbench) .bench-target > span:first-of-type:not(:last-child) {
		padding-inline-end: var(--ui-gap);
		border-inline-end: 1px solid var(--lunar-edge);
	}
	:global(.workbench) .comparison { flex-wrap: wrap; gap: var(--ui-seam); }
	:global(.workbench .game-keys) button:is(.chosen, [aria-pressed=true]) {
		background: var(--desktop-title);
		color: white;
	}
	:global(.workbench) *:is(.bench-target, :global(.transport button), .stepper button, .comparison button, :global(header button)) {
		min-width: var(--ui-key-height);
		min-height: var(--ui-key-height);
		padding: var(--ui-key-padding);
	}
	@media (max-width: 740px) {
		:global(.workbench) .brief { align-items: stretch; }
		:global(.workbench) .order { width: 100%; }
	}
	.reading { flex: 1; }
	.reading :global(svg) { vertical-align: middle; }
	.brief-link {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font: var(--game-label);
		color: var(--lunar-sand);
		text-decoration: underline;
		text-underline-offset: 3px;
	}
	.missed {
		color: var(--lunar-coral);
	}
	@media (max-width: 740px) {
		.brief.withCase {
			justify-content: center;
		}
		/* Make room for the ram and both input racks below the current pair. */
		.pairing .order > p,
		.pairing .order > small {
			display: none;
		}
		.pairing .order {
			gap: 4px;
			font-size: 13px;
		}
		.withCase .cutaway {
			width: 100%;
		}
		.brief {
			gap: 5px;
		}
		nav button {
			min-width: 27px;
			padding: 6px;
		}
		button {
			font-size: 12px;
			padding: 7px 6px;
		}
		.brief {
			padding: 6px 3px;
			line-height: 1.39;
		}
		.row {
			gap: 4px;
		}
	}
	@media (width > 665px) {
		:global(.flight) .ticket.stamp.liveVisit { display: none; }
	}
	@media (max-width: 665px) {
		/* The roof sits below the visitor here. Keep their ticket on
		   screen during playback and allow two lines for the reply. */
		:global(.flight .stableVisit) .ticket.stamp button { min-height: 53px; }
		:global(.flight .stableVisit) .ticket.stamp .inspect { flex: 1 1 auto; }
	}
	@media (min-width: 900px) and (max-width: 1169px) {
		:global(.flight:has(.views) .compact) .ticket.stamp {
			position: static;
			box-sizing: border-box;
			width: 100%;
			padding: 0;
			border: 0;
		}
	}
	:global(.compact) nav {
		flex-wrap: wrap;
		max-width: 50%;
	}
	:global(.compact) nav button {
		font-size: 13px;
		padding: 3px;
		min-width: 30px;
		min-height: 30px;
		border-width: 1px;
	}
	:global(.flight .compact) .brief {
		padding: 0;
		background: transparent;
	}
	@media (min-width: 560px) and (max-width: 899px) and (max-height: 520px) {
		.order:has(.addressWatch, .jobWatch) > :not(.addressWatch, .jobWatch) {
			display: none;
		}
		.addressWatch :global(.trail),
		.jobWatch :global(.track) {
			grid-template-columns: minmax(0, 1fr) clamp(320px, 55%, 380px);
			align-items: center;
			min-height: 36px;
		}
	}
	:global(.compact) .order {
		width: 100%;
		min-width: 0;
		gap: 0;
	}
	:global(.compact) .ticket .target {
		min-height: 26px;
		flex: 1 1 130px;
		justify-content: start;
		line-height: 1.35;
	}
	@media (max-width: 740px) {
		/* Keep the last row of equipment in reach while following a ticket.
		   The crosshair opens the same promises as the full target line. */
		:global(.flight .compact) .order.watchingJob {
			display: grid;
			grid-template-columns: 34px minmax(0, 1fr);
			align-items: end;
			gap: 4px;
		}
		:global(.flight .compact) .order.watchingJob > :not(.ticket) { grid-column: 1 / -1; }
		:global(.flight) .watchingJob .ticket .target {
			min-height: 35px;
			justify-content: center;
			border: 1px solid var(--lunar-rim);
			padding: 0;
		}
		:global(.flight) .watchingJob .ticket .target > span { display: none; }
	}
	@media (min-width: 960px) and (pointer: fine) {
		:global(.flight .compact) .ticket.stamp button,
		:global(.flight) .stepper button {
			min-width: var(--ui-key-height);
			min-height: var(--ui-key-height);
			padding: var(--ui-key-padding);
			gap: var(--ui-gap);
		}
		:global(.flight .compact) .ticket.stamp button:not(.inspect, .shelf-time) {
			padding-inline: var(--ui-seam);
		}
		:global(.flight .compact) .order { padding: var(--ui-seam) var(--ui-gap) var(--ui-gap); }
		:global(.flight .compact) .ticket .target { padding-block: 1px; gap: var(--ui-gap); }
		:global(.flight .compact) .ticket.stamp { padding: var(--ui-seam); gap: var(--ui-seam); }
		:global(.flight .compact) .ticket.stamp .inspect { flex: 1 1 auto; justify-content: space-between; }
	}
	@media (max-width: 380px) and (max-height: 760px) {
		:global(.pairedDials) .checks { gap: 2px; padding: 2px; }
		:global(.pairedDials) .checks span { width: 5px; height: 5px; }
		:global(.pairedDials) .ticket.stamp .inspect { padding-block: 1px; }
	}
	@media (max-width: 500px) {
		:global(.flight) .magnify .cutaway { justify-content: center; }
		:global(.flight) .magnify .order:has(.contents) {
			flex-basis: 100%;
			gap: 3px;
			text-wrap: pretty;
		}
		:global(.flight) .magnify .order:has(.contents) > :is(.comparison, .contents) { order: -2; }
		:global(.flight) .magnify .order:has(.contents) > strong { order: -1; }
	}
	@media (max-width: 340px) {
		:global(.flight) .brief {
			padding-inline: 0;
		}
	}
	:global(.expanse) .brief,
	.rooms {
		display: flex;
		align-items: center;
		gap: 6px;
		border: 0;
		padding: 0;
	}
	:global(.expanse .console) button { font: var(--game-label); padding: 6px; }
	:global(.expanse) .rent { background: transparent; border: 0; }
	.rooms button span { display: inline-block; width: 14px; text-align: left; }
	.rooms button span:empty { display: none; }
	:global(.expanse) .rooms button:has(span:empty) { padding-inline: 13px; }
	:global(.expanse) .brief { margin: 0; }
	:global(.expanse) .missed { color: var(--lunar-coral); }
</style>

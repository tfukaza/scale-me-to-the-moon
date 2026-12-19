# Fleet contract

**Staff Campaign** · What would you sign before the launch manifest is final?

## Six months of growth

The rocket works makes nose cones. A host can run two Pods. Together they fill one lot of cones per hour. Orders grow from four lots per hour to six, nine and twelve. For eight days starting on day 91 the yard needs sixteen each hour.

Choose **Watch peak** on the service floor. Count how many lots reach the crews. Watch the blue rental cabinet and the paired press. A rental takes six hours to boot. Once a slot is available a new Pod needs another hour. Pods start when there is demand. Can you predict the first full shipment before the interlock turns green?

Tap **Warm**, **Limit**, **Extra** or **Early** on Rentals to try another booking. Shift-click steps back. Select the machine for exact settings. Open **Orders** or the bill beside it to investigate a shortage or a charge. Step an hour at a time or choose **Next change**. A paused edit and Undo keep the same hour. Select the lot count to compare the order with what the crew received.

Keep 99.8% of orders supplied over 180 days. Spend at most 15,000 credits, including up to 1,600 on hardware at signing. No shortage can last over twelve hours.

## The spending cut

Finance accepts 99% service for 8,500 credits. Compare a rental with a host purchased on day one. Each rental costs eight credits a day even during startup. Buying costs 400 credits up front and one per day after delivery on day 15. A purchased host goes offline on days 130–132.

Once you buy hardware, choose **Outage** beside the purchase dial. One red cross means an owned host is down. Can the service fully recover before that host does?

The supplier also offers a discount for a commitment. Cover a fixed number of rental hosts each hour for 30, 90 or 180 days. Each costs six, five or four credits per day respectively. The supplier bills every covered hour. Unused coverage expires each hour. Signing the contract boots no machines. Watch the bill after the hardware arrives.

## Three sales forecasts

The peak could be twelve, sixteen or eighteen lots per hour. Use the same policy for all three schedules. You can spend 2,400 on hardware. Keep the average bid within 7,750 credits. Every forecast needs 99% of orders filled and no shortage longer than twelve hours. Follow the rapid forecast through the peak. Which limit would leave the same crew waiting eight days? Check how much of that capacity the slow forecast would use.

Cycle the forecast above the platform while paused. A capped rental fleet can have Pods waiting for space and other Pods already starting. Follow both counts for another hour. The selected view changes which orders you inspect. The promise still applies to all three forecasts.

## A year of tank orders

The next contract lasts 365 days. Tank orders rise from five lots an hour to eight, then fourteen for 60 days. They drop to nine and finally six. Delivery slips to day 30. One purchased host fails on days 152–154. Every rental equivalent serving orders adds two credits per day for transfers. The up-front limit is lifted. The full-year bid must stay within 12,600 credits and supply 99.5% of lots.

A renewed contract near the end of the year still has to be paid in full. Find the balance beyond day 365. Would you buy the same hours twice?

## Author notes

The scenario supplies the schedule, outages, rates and grading. The calendar application samples serving capacity and completed orders during the same portfolio run that supplies the final bill. The shared engine owns hourly startup, Pod placement, delivery, service and charges. Forecast selection changes the displayed workload. It cannot choose the forecast used for grading.

[AWS scheduled scaling](https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-scheduled-scaling.html) motivates advance bookings. [AWS Savings Plans](https://docs.aws.amazon.com/savingsplans/latest/userguide/what-is-savings-plans.html) motivate an hourly commitment. Here the unit is a rental equivalent. Prices, term lengths, startup delays and supply contracts are fictional.

The [platform recording](../recordings/fleet-peak.mp4) shows the first two contracts. Hour 1 describes the order that closed one hour after the start of the day. The platform and the order inspector share this cutoff. **Watch peak** and **Outage** slow the same replay clock to 1/60× and stop at recovery or after a short observation window. They never change the bill.

## Playtest evidence

The original four contracts allowed the same nine-host purchase to clear the last three goals. The revised six-month offers include a limit on money available at signing. The three-forecast mean falls from 8,900 to 7,750 credits. The original workloads and service times are unchanged.

The starting plan filled 99.675% of orders. The opening hour on day 91 filled 9 of 16. The first hour looked the same after keeping four rentals warm and booking twelve extra seven hours early. The next hour told the story. All sixteen orders now fit. The peak shortage dropped from seven hours to one, and the season reached 99.823%.

Covering six rentals for 180 days brought the bill from 12,287.33 to 8,447.33 credits. Buying four hosts and covering four rentals instead cost 7,685.67. In the three-forecast run, removing the warm floor and the extra reservation from that second plan brought the mean to 7,683.67. An alternative with six hosts purchased and two covered cost 7,617.67 with a twelve-rental limit. Capping rentals at ten saved money but left the Rapid forecast short for 192 hours.

For the year, buying seven hosts, covering four for 180 days and leaving renewals off cost 12,439.42 credits. Renewal left 2,800 outstanding for a total of 17,059.42. Nine purchased hosts without coverage cost 11,196.58 and also met the service promise.

Fresh Campaign playthroughs at 1280×760 and 390×844 carried all four goals through reload. Checked a touch drag, Undo, keyboard selection, hour-by-hour recovery and rewind, the Rapid shortage jump, and the renewal charge. Forecast selection changed only the inspection. At 1.25 and 2.625 device pixel ratios, the stacks kept equal whole physical pixels when resized and rotated. Short screens scroll to reveal the remaining controls.

Each starter failed, each measured win had an alternative and each carried design above failed the next contract before edits. Replaying with seeds 17 and 7143, renaming controls and changing only grading thresholds preserved the order journal. The same operations without the planner returned identical measurements.

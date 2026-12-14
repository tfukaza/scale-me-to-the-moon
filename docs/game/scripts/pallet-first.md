# Pallet yard · first

A printer sends a teal diamond, then requests it back. A loaded tray must leave its parcel on a durable shelf. An empty tray has only a shape tag. Follow the reply pulse. If the reply comes back empty, which shelf did the second tray visit? The source keeps the parcel when a copy leaves.

## Model notes

Paired replay on the shared engine. The sorter, tray transport and warehouse service are application operations. The engine owns time, broker order and cache state through shared resources. The profile supplies the load and deadlines. See the yard playtest report for tested builds.

# Observability

Observability is not just a component category — it's a **core game mechanic with its own progression arc**. It mirrors how real-world backend teams evolve from manual inspection to sophisticated automated monitoring.

## Early Game: Manual Inspection

At the start, you have **no monitoring tools**. The only way to know what's happening is to click on individual components and inspect them — check a server's connection count, look at a database's query queue, hover over dots to see if they're timing out. You are the monitoring system.

This is intentionally tedious. When an outage event hits, you're scrambling — clicking around trying to find which component broke.

## Mid Game: Metrics & Logs

As you progress, you unlock observability components:

- **Log Collector** — Attach to any component to capture its event stream. Without it, a component's history is invisible.
- **Metrics Agent** — Track key numbers over time (request rate, error rate, latency, queue depth). Gives mini time-series graphs on each monitored component.
- **Log Aggregator** — Collects logs from multiple Log Collectors into a single searchable feed.

## Late Game: Dashboards, Alerts, and Automation

- **Dashboard** — A custom panel the player builds by dragging in metrics from any monitored component. This is the game's equivalent of building a Grafana dashboard.
- **Alert Rules** — Player-defined conditions that trigger alerts. Example: "If error rate on any server exceeds 5% for 10 seconds, flash a warning."
- **Auto-Remediation** — Wire an alert to an action: "If server health check fails, automatically reroute traffic away from it." This is the endgame equivalent of automated runbooks.

## Why This Matters

The progression creates a satisfying arc:

1. Your system is small enough to inspect manually.
2. Things get too complex to eyeball. You start placing metrics agents.
3. You build dashboards and alert rules. Catch outages in seconds instead of discovering them 30 seconds later.
4. You set up auto-remediation. A server crashes and traffic reroutes before you notice.

Observability components cost money but *not* having them costs more in missed problems and slow response times. The player learns that monitoring is an investment, not overhead.

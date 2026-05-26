# Security & Observability

Two operational mechanics with their own progression arcs: defending the system from adversarial traffic and misconfigured access, and gaining visibility into what's happening so you can react.

---

## Security & Threats

### Overview

Security is not a checkbox — it's an active gameplay mechanic. The player's infrastructure is under constant probing by malicious actors, and insufficient security has real consequences beyond just "failing a check."

All security mechanics operate at the **infrastructure level**, consistent with the game's scope. We don't simulate application-layer vulnerabilities (SQL injection, XSS) — we simulate infrastructure misconfigurations, exposed services, network-level attacks, and access control failures.

### Malicious user profiles

Alongside normal users, the game includes **adversarial user profiles** that actively try to exploit the system:

- **Script kiddie** — sends high-volume garbage requests trying to overwhelm the system. Easily blocked by basic rate limiting, but without it they'll flood your queues.
- **Data scraper** — makes rapid sequential reads trying to dump your entire database. Looks like normal traffic at first glance but has telltale patterns (sequential IDs, no session, high request rate from one source).
- **Infiltrator** — the most dangerous. Patiently probes for unprotected internal endpoints. If your internal services are exposed without network isolation, the infiltrator finds a path from the public internet to your database and exfiltrates data. Purely an infrastructure problem — exploits missing network segmentation and overly permissive access.
- **DDoS botnet** — coordinated flood from many sources. Per-IP rate limiting doesn't help. Requires upstream filtering (CDN, WAF) or auto-scaling to absorb.

### Data isolation & network segmentation

Not all nodes should be reachable from everywhere:

- **Public zone**: gateway, CDN, load balancer — internet-facing
- **Application zone**: servers, workers — reachable only from public zone
- **Data zone**: databases, caches — reachable only from application zone

Without proper segmentation, an attacker who compromises a public-facing node can reach the database directly. The game makes this visible: an infiltrator finding a direct path from internet to database is a catastrophic security event.

The grid-based wire system reinforces this naturally — if there's no wire from web server to payment database, there's no path for an attacker to traverse. **Network topology IS the security boundary.**

### Principle of least privilege

Services should only have access to what they need:
- A blog-reads web server shouldn't have a wire to the payment database
- A thumbnail worker shouldn't reach the auth service
- An analytics dashboard shouldn't have write access to production

Every unnecessary connection is an attack surface. The player learns this when an infiltrator exploits an overly connected topology — "the attacker reached the user database through the logging service because you wired them together for convenience."

### Encryption in transit (TLS)

Connections between nodes can optionally have TLS enabled:
- **Without TLS**: traffic between services is readable. Compromise one node, sniff all traffic on connected wires — credentials, tokens, user data.
- **With TLS**: traffic is encrypted. Compromising one node only exposes that node's data.
- **Cost**: small latency overhead per connection (handshake) and CPU on both ends.

Simple per-connection toggle with a meaningful tradeoff — a good introductory security mechanic.

### Firewall mechanics

Firewalls are placed between zones and need configuration:
- **IP-based rules**: block/allow by source
- **Rate limiting**: per-source request caps
- **Geo-blocking**: block traffic from specific regions (tradeoff: blocks legitimate travelers)

A misconfigured firewall (too permissive) lets attacks through. An over-configured firewall (too restrictive) blocks legitimate traffic during spikes. The player learns to tune the balance — rate limiting that's perfect for steady traffic might block real users during a viral spike.

### Credential & certificate management

Timed events that create operational pressure:

- **Certificate expiry**: "Your TLS certificate expires in 60 game-seconds. Renew it or your gateway stops accepting connections." Forces the player to have a process (or pay the cost of an outage).
- **Credential rotation**: periodic requirement to rotate database passwords and API keys. Nodes using old credentials lose connectivity until updated.

These aren't combat — they're operational hygiene. Neglecting them causes self-inflicted outages.

### Compromised third-party services

An external dependency (CDN provider, external API, third-party auth) starts behaving unpredictably — errors, corrupt data, latency spikes, complete outage.

Teaches **blast radius thinking**: how much of your system breaks when one dependency fails? Players who built tight coupling to external services learn to add circuit breakers, fallbacks, and graceful degradation.

### Consequences of a breach

When a malicious actor successfully infiltrates:
- **Data exfiltration**: attacker copies data. Visible as unusual outbound traffic. Reputation damage, potential scenario failure.
- **Data corruption**: attacker modifies or deletes data. Without a backup system, recovery is impossible.
- **Service disruption**: attacker overloads internal services from inside, causing cascading failures that look like infrastructure problems (not attacks) — making diagnosis harder without proper observability.

### Authentication & authorization

- **Auth service** validates that requests come from legitimate users
- Without auth, any request that reaches your servers is treated as valid
- Internal service-to-service communication should also be authenticated (mTLS, service tokens) to prevent lateral movement after a breach

### Security as a tradeoff

Security components add latency, cost money to run, and add configuration complexity. Tension is real:
- A system without any security is fast and cheap but vulnerable
- A system with maximum security is slow and expensive
- Rate limiting that blocks a DDoS also blocks real users during a viral spike
- Geo-blocking protects against certain attacks but locks out legitimate users abroad
- TLS adds latency to every internal request

The player must find the right level for their scenario. A personal blog needs less security than an e-commerce platform handling payments.

---

## Observability

Observability is not just a component category — it's a **core game mechanic with its own progression arc**. It mirrors how real-world backend teams evolve from manual inspection to sophisticated automated monitoring.

### Early game: manual inspection

At the start, you have **no monitoring tools**. The only way to know what's happening is to click on individual components and inspect them — check a server's connection count, look at a database's query queue, hover over dots to see if they're timing out. **You are the monitoring system.**

This is intentionally tedious. When an outage event hits, you're scrambling — clicking around trying to find which component broke.

### Mid game: metrics & logs

As you progress, you unlock observability components:

- **Log Collector** — Attach to any component to capture its event stream. Without it, a component's history is invisible.
- **Metrics Agent** — Track key numbers over time (request rate, error rate, latency, queue depth). Mini time-series graphs on each monitored component.
- **Log Aggregator** — Collects logs from multiple Log Collectors into a single searchable feed.

### Late game: dashboards, alerts, automation

- **Dashboard** — A custom panel the player builds by dragging in metrics from any monitored component. The game's equivalent of building a Grafana dashboard.
- **Alert Rules** — Player-defined conditions that trigger alerts. "If error rate on any server exceeds 5% for 10 seconds, flash a warning."
- **Auto-Remediation** — Wire an alert to an action: "If server health check fails, automatically reroute traffic away from it." The endgame equivalent of automated runbooks.

### Why this matters

The progression creates a satisfying arc:

1. Your system is small enough to inspect manually.
2. Things get too complex to eyeball. You start placing metrics agents.
3. You build dashboards and alert rules. Catch outages in seconds instead of discovering them 30 seconds later.
4. You set up auto-remediation. A server crashes and traffic reroutes before you notice.

Observability components cost money but *not* having them costs more in missed problems and slow response times. **Monitoring is an investment, not overhead.**

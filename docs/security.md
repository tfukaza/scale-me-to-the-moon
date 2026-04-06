# Security & Threats

## Overview

Security is not just a checkbox — it's an active gameplay mechanic. The player's infrastructure is under constant probing by malicious actors, and insufficient security has real consequences beyond just "failing a check."

All security mechanics operate at the **infrastructure level**, consistent with the game's scope. We don't simulate application-layer vulnerabilities (SQL injection, XSS) — we simulate infrastructure misconfigurations, exposed services, network-level attacks, and access control failures.

## Malicious User Profiles

Alongside normal user profiles (casual browsers, power users), the game includes **adversarial user profiles** that actively try to exploit the system:

- **Script kiddie** — sends high-volume garbage requests trying to overwhelm the system. Easily blocked by basic rate limiting, but without it they'll flood your queues.
- **Data scraper** — makes rapid sequential reads trying to dump your entire database. Looks like normal traffic at first glance but has telltale patterns (sequential IDs, no session, high request rate from one source).
- **Infiltrator** — the most dangerous. Patiently probes your system for unprotected internal endpoints. If your internal services are exposed without network isolation, the infiltrator finds a path from the public internet to your database and exfiltrates data. Exploits missing network segmentation and overly permissive access — purely an infrastructure problem.
- **DDoS botnet** — coordinated flood from many sources. Rate limiting per-IP doesn't help because it's distributed. Requires upstream filtering (CDN, WAF) or auto-scaling to absorb.

## Data Isolation & Network Segmentation

Players should learn that not all nodes should be reachable from everywhere:

- **Public zone**: gateway, CDN, load balancer — internet-facing
- **Application zone**: servers, workers — reachable only from the public zone
- **Data zone**: databases, caches — reachable only from the application zone

Without proper segmentation, an attacker who compromises a public-facing node can reach the database directly. The game should make this visible: an infiltrator finding a direct path from the internet to the database is a catastrophic security event.

The grid-based wire system reinforces this naturally — if there's no wire from the web server to the payment database, there's no path for an attacker to traverse. Network topology IS the security boundary.

## Principle of Least Privilege

Services should only have access to what they need:

- A web server handling blog reads shouldn't have a wire to the payment database
- A worker processing image thumbnails shouldn't be able to reach the auth service
- An analytics dashboard shouldn't have write access to the production database

Every unnecessary connection is an attack surface. The player learns this when an infiltrator exploits an overly connected topology — "the attacker reached the user database through the logging service because you wired them together for convenience."

## Encryption in Transit (TLS)

Connections between nodes can optionally have TLS enabled:

- **Without TLS**: traffic between services is readable. An attacker who compromises one node can sniff all traffic on connected wires — credentials, session tokens, user data.
- **With TLS**: traffic is encrypted. Compromising one node only exposes that node's data, not the entire network's traffic.
- **Cost**: TLS adds a small latency overhead per connection (handshake cost) and CPU usage on both ends.

This is a simple per-connection toggle with a meaningful tradeoff — a good introductory security mechanic.

## Firewall Mechanics

Firewalls are placed between zones and need configuration:

- **IP-based rules**: block/allow by source
- **Rate limiting**: per-source request caps
- **Geo-blocking**: block traffic from specific regions (tradeoff: blocks legitimate travelers)

A misconfigured firewall (too permissive) lets attacks through. An over-configured firewall (too restrictive) blocks legitimate traffic during spikes. The player learns to tune the balance — rate limiting that's perfect for steady traffic might block real users during a viral spike.

## Credential & Certificate Management

Timed events that create operational pressure:

- **Certificate expiry**: "Your TLS certificate expires in 60 game-seconds. Renew it or your gateway stops accepting connections." Forces the player to have a process (or pay the cost of an outage). Teaches the real-world pain of certificate management.
- **Credential rotation**: periodic requirement to rotate database passwords and API keys. Nodes using old credentials lose connectivity until updated.

These aren't combat — they're operational hygiene. Neglecting them causes self-inflicted outages.

## Compromised Third-Party Services

An external dependency (CDN provider, external API, third-party auth service) starts behaving unpredictably:

- Returns errors or corrupt data
- Latency spikes dramatically
- Goes completely offline

Teaches blast radius thinking: how much of your system breaks when one dependency fails? Players who built tight coupling to external services learn to add circuit breakers, fallbacks, and graceful degradation.

## Consequences of a Breach

When a malicious actor successfully infiltrates the system:

- **Data exfiltration**: the attacker copies data from the database. Visible as unusual outbound traffic. Reputation damage, potential scenario failure.
- **Data corruption**: the attacker modifies or deletes data. If no backup system is in place, recovery is impossible.
- **Service disruption**: the attacker overloads internal services from the inside, causing cascading failures that look like infrastructure problems (not attacks) — making diagnosis harder without proper observability.

## Authentication & Authorization

- **Auth service** validates that requests come from legitimate users
- Without auth, any request that reaches your servers is treated as valid
- Internal service-to-service communication should also be authenticated (mTLS, service tokens) to prevent lateral movement after a breach

## Security as a Tradeoff

Security components add latency (every request passes through an extra layer), cost money to run, and add configuration complexity. The tension is real:

- A system without any security is fast and cheap but vulnerable
- A system with maximum security is slow and expensive
- Rate limiting that blocks a DDoS also blocks real users during a viral spike
- Geo-blocking protects against certain attacks but locks out legitimate users abroad
- TLS adds latency to every internal request

The player must find the right level for their scenario. A personal blog needs less security than an e-commerce platform handling payments.

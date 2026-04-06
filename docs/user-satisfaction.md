# User Satisfaction

## Overview

User satisfaction is the RollerCoaster Tycoon "peep happiness" of this game. Instead of abstract metrics like "uptime 99.2%", the player sees individual users with names, faces, and moods — making the consequences of infrastructure decisions personal and visceral.

## User Dashboard

A dedicated panel (think RollerCoaster Tycoon's guest list) that shows all active users:

- **Name and avatar** — each user is a named individual, not an anonymous request
- **Current mood** — happy, neutral, frustrated, angry (based on aggregated experience)
- **Current action** — what they're doing right now ("Reading blog post", "Uploading photo", "Waiting for search results...")
- **Latency experience** — the last few request latencies they experienced, with color coding (green = fast, orange = slow, red = unacceptable)
- **Satisfaction score** — a rolling average of their experience over time
- **Patience remaining** — how close they are to leaving (based on their tolerance profile)

## Satisfaction Calculation

Each user's satisfaction is computed from their aggregated experience:

- **Successful requests** increase satisfaction (especially fast ones)
- **Slow requests** (above their tolerance threshold) decrease satisfaction
- **Failed/timed-out requests** significantly decrease satisfaction
- **Consecutive failures** have compounding negative effect (patience wearing thin)
- **Recovery** is slow — a user who had a bad experience takes time to become happy again, even if subsequent requests are fast

Different user profiles have different tolerances:
- A "casual browser" might tolerate 5-second latency without complaint
- A "power user" gets frustrated above 2 seconds
- A "paying customer" has very low tolerance and high impact on revenue

## Mood States

| Mood | Condition | Visual |
|------|-----------|--------|
| Happy | Consistent fast responses, no errors | Green indicator |
| Neutral | Acceptable latency, occasional hiccups | No indicator |
| Frustrated | Multiple slow responses or a recent timeout | Orange indicator |
| Angry | Repeated failures, high latency | Red indicator |
| Churned | Patience exhausted — user leaves | Gray, crossed out |

## Ripple Effects

Frustrated users don't just silently leave — they affect the system around them:

- **Reputation decay**: churned users reduce the rate of new user acquisition. A system that consistently makes users angry attracts less traffic over time. This is a slow-moving but powerful feedback loop — you can't just fix the server and pretend the outage never happened.
- **Organic growth**: a system with consistently happy users attracts more traffic. Word of mouth brings in new users faster than baseline. High satisfaction compounds into a growing user base.
- **Scoring impact**: a player who maintains high satisfaction throughout a scenario scores better than one who oscillates between crashes and recovery, even if the aggregate uptime numbers are similar. Sustained quality beats burst fixes.

This teaches a real-world lesson: reputation takes time to build and seconds to destroy. A 5-minute outage that churns 20% of your users has consequences that last far longer than 5 minutes.

## Aggregate View

The dashboard also shows aggregate stats:
- **Overall satisfaction** — percentage of users in each mood state
- **Churn rate** — users leaving per minute
- **At-risk users** — users close to churning (low patience remaining)
- **Happiest / unhappiest user** — quick identification of extremes
- **Reputation score** — affects new user acquisition rate

## Revenue Tie-In

Different users have different revenue values:
- **Paying customers** generate more revenue per request but have lower tolerance
- **Free-tier users** generate less revenue but are more forgiving
- **High-value users** (enterprise accounts, whales) are rare but losing one is disproportionately costly

This creates prioritization decisions: if your paying customers are frustrated but your free-tier users are happy, where do you invest your limited upgrade budget? Do you add a dedicated fast lane for premium users, or improve the system for everyone?

## Why This Matters

Raw metrics (99.2% uptime, 450ms avg latency) are abstract. Seeing "Alice is angry because her last 3 uploads timed out" creates an emotional connection that motivates the player to fix the problem. It also teaches a real-world lesson: backend performance isn't about numbers on a dashboard — it's about people having a good or bad experience.

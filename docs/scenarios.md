# Scenarios

## Overview

Scenarios are predefined challenges that present the player with a specific product to build and scale. Each scenario has different traffic patterns, request types, data access patterns, and scaling requirements — which means different tech stacks and architectures are optimal for each one.

The purpose of scenarios is to prevent a single "build everything" meta-strategy. A food delivery app has fundamentally different infrastructure needs than a real-time FPS game, and the player should discover this through play.

## Scenario Structure

Each scenario defines:
- **Product description** — what the app does, who uses it
- **Request types** — the specific API endpoints and traffic mix
- **User profiles** — different user behaviors (casual browsers, power users, bots)
- **Traffic patterns** — steady growth, bursts, peak hours, viral spikes
- **Win condition** — minimum uptime, throughput, and latency targets
- **Scoring** — rewarding better throughput, higher uptime, and cost efficiency beyond the win condition (see [metrics.md](metrics.md))

## Scenario Ideas

### Personal Blog
The starter scenario. A simple read-heavy blog with occasional writes. Low traffic, simple topology. Teaches basic request routing, database queries, and the request-response lifecycle.

### Food Delivery App
Mixed read/write workload. Users browse restaurants (read-heavy), place orders (write-heavy bursts), and track deliveries (real-time polling or WebSocket). Requires handling geographic routing, order state consistency, and notification delivery. Peak hours create extreme load spikes.

### Social Media Platform
High write volume (posts, likes, comments), fan-out reads (timelines, feeds), media uploads (large payloads to object storage), and search. Requires caching strategies for feeds, async processing for notifications, and sharding for user data. Viral content creates cache stampedes.

### Real-Time FPS Game
Persistent WebSocket connections, ultra-low latency requirements, game state synchronization. Very different from HTTP request/response — the player must build for sustained connections rather than throughput. Packet loss and jitter matter more than raw bandwidth. Requires edge servers and regional deployment.

### Video Platform (YouTube-like)
Massive asymmetry: writes are rare but enormous (video upload + transcode), reads are frequent but served from CDN/cache. The challenge is the transcoding pipeline (worker queues, object storage) and CDN cache management. Storage costs dominate.

### E-Commerce Platform
Transaction-heavy with strict consistency requirements. Inventory management needs distributed locks or serialized writes. Flash sales create extreme burst patterns. Payment processing requires reliable async workflows. Read-after-write consistency is critical (user adds to cart, cart must reflect immediately).

### Chat / Messaging App
Persistent connections (WebSocket), message delivery guarantees, presence tracking, push notifications. The challenge is managing millions of concurrent connections efficiently and ensuring message ordering. Fan-out to group chats creates write amplification.

## Why Multiple Scenarios Matter

Each scenario pushes the player toward different parts of the tech tree:
- **Blog** → basic caching, read replicas
- **Food delivery** → message queues, geographic routing, real-time updates
- **Social media** → fan-out architecture, sharding, async processing
- **FPS game** → WebSocket servers, edge computing, low-latency networking
- **Video platform** → worker pipelines, object storage, CDN
- **E-commerce** → distributed transactions, strong consistency, rate limiting
- **Chat** → connection management, message brokers, presence systems

A player who only knows how to build a blog architecture will fail at the FPS scenario. This forces learning and experimentation across the full tech stack.

import type { GuideArticle } from '../types';

export const article: GuideArticle = {
	id: 'api-gateways',
	title: 'API Gateways: The Front Door to Your Backend',
	category: 'networking',
	summary: 'How API gateways act as a single entry point for all client traffic, handling routing, authentication, and rate limiting before requests ever reach your services.',
	sections: [
		{
			heading: 'What is an API gateway and why does it exist?',
			body: `In a modern backend, you rarely have just one server doing everything. You have dozens or hundreds of services: one for user accounts, one for payments, one for search, one for notifications. A client — a browser, a mobile app, a game client — shouldn't need to know about all of them. It shouldn't need to maintain separate URLs, authentication flows, and protocols for each service.

An **API gateway** is a single entry point that sits between your clients and your backend services. Every request from the outside world goes through the gateway first. The gateway then decides which internal service should handle the request and forwards it there.

This provides three core benefits. First, **routing**: the gateway inspects the request path, headers, or payload and sends it to the correct service. A request to /users goes to the user service; a request to /payments goes to the payment service. Second, **protocol translation**: the gateway can accept HTTP from clients but communicate with internal services over gRPC, WebSockets, or message queues. The client doesn't need to know what's behind the curtain. Third, **simplification**: instead of exposing every microservice directly to the internet (each with its own TLS certificate, domain, and firewall rules), you expose one endpoint — the gateway — and keep everything else private.`,
		},
		{
			heading: 'What an API gateway does',
			body: `A gateway does far more than just forward requests. It's the place where you enforce cross-cutting concerns — things that apply to every request regardless of which service handles it.

**Authentication and authorization**: The gateway can verify that every incoming request has a valid API key, JWT token, or OAuth credential before it even reaches your services. This means your individual services don't need to implement auth checks themselves. If a request is unauthorized, the gateway rejects it immediately.

**Rate limiting**: To protect your services from being overwhelmed — whether by a traffic spike, a misbehaving client, or a denial-of-service attack — the gateway can enforce limits like "no more than 100 requests per second from a single IP." Requests that exceed the limit get a 429 (Too Many Requests) response without consuming any backend resources.

**Request routing and load balancing**: The gateway doesn't just pick the right service — it can also distribute traffic across multiple instances of that service. If you have five copies of your user service running, the gateway can round-robin requests across them or route to the least-loaded instance.

**API versioning**: When you release a new version of an API, the gateway can route /v1/users to the old service and /v2/users to the new one. This lets you run both versions simultaneously during a migration without clients needing to change anything until they're ready.

**Request and response transformation**: The gateway can modify requests on the way in (adding headers, rewriting paths) and responses on the way out (stripping internal fields, compressing payloads). This decouples your internal API shape from what clients see.`,
		},
		{
			heading: 'Gateway vs reverse proxy vs load balancer',
			body: `These three concepts overlap, and that causes a lot of confusion. Here's how they differ.

A **reverse proxy** sits in front of your servers and forwards client requests to them. The client talks to the proxy, not the server directly. The proxy can cache responses, terminate TLS, and hide your internal network topology. Nginx and HAProxy are classic reverse proxies. A reverse proxy usually operates at the HTTP level and doesn't know much about your API's business logic.

A **load balancer** distributes incoming traffic across multiple servers to prevent any single server from being overwhelmed. It can operate at Layer 4 (TCP — just forwarding raw connections) or Layer 7 (HTTP — inspecting URLs and headers). A load balancer's job is narrow: spread the load evenly. AWS ELB and HAProxy are common examples.

An **API gateway** does both of those things but also understands your API. It knows about routes, versions, authentication schemes, rate limits, and request transformations. It's application-aware in a way that a plain reverse proxy or load balancer is not.

In practice, the lines blur. Nginx can be configured to do API gateway things. Kong is built on Nginx but adds gateway features. AWS API Gateway is a fully managed service that combines all three roles. The key distinction is the **level of application awareness**: a load balancer moves traffic, a reverse proxy mediates it, and an API gateway manages it.`,
		},
		{
			heading: 'When a gateway becomes a bottleneck',
			body: `Because **all traffic flows through the gateway**, it is by definition a chokepoint. This creates two serious risks.

The first is **throughput saturation**. Every request and response passes through the gateway, so the gateway must handle the sum of all traffic to all services. If your gateway can process 10,000 requests per second but your services collectively receive 12,000, the gateway becomes the ceiling. It doesn't matter how much capacity your backend has — clients can't get through the front door.

The second is **single point of failure**. If the gateway goes down, everything goes down. No requests reach any service. This is fundamentally different from a single backend service failing — when one service dies, other services still work. When the gateway dies, your entire system is offline.

The standard mitigations are **horizontal scaling** and **redundancy**. You run multiple instances of the gateway behind a simple Layer 4 load balancer (or DNS round-robin). If one gateway instance crashes, others absorb the traffic. You also need to keep the gateway's per-request work minimal — heavy computation or I/O in the gateway layer amplifies the bottleneck. Authentication checks that call an external service on every request, for example, can be replaced with local JWT validation to keep the gateway fast.

Another risk is **latency overhead**. Every request now has an extra network hop: client to gateway, then gateway to service. For most systems, this adds less than a millisecond. But at scale, or with a poorly configured gateway doing heavy processing, this overhead compounds.`,
		},
		{
			heading: 'Real-world examples',
			body: `**AWS API Gateway** is a fully managed service from Amazon. You define routes, attach Lambda functions or HTTP backends, and AWS handles scaling, TLS, authentication, throttling, and monitoring. It's popular for serverless architectures where you don't want to manage any infrastructure yourself. The tradeoff is cost — at high volumes, per-request pricing adds up — and less control over low-level behavior.

**Kong** is an open-source API gateway built on top of Nginx and OpenResty (Lua scripting on Nginx). It supports plugins for authentication, rate limiting, logging, and request transformation. Kong can run self-hosted or as a managed cloud service. It's a common choice for teams that want gateway features with full control over the deployment.

**Nginx** started as a web server and reverse proxy, but with its Plus (commercial) edition and community modules, it's frequently used as a lightweight API gateway. It's extremely fast at raw HTTP proxying and TLS termination. Teams that already use Nginx as a reverse proxy often extend it with gateway-like configuration rather than introducing a separate tool.

**Envoy** is a modern, high-performance proxy originally built at Lyft. It's designed for microservice architectures and is the default data plane in service mesh systems like Istio. Envoy provides advanced traffic management, observability, and resilience features (circuit breaking, retries, timeouts) out of the box.

Each of these sits on a spectrum of control vs. convenience. Managed services like AWS API Gateway minimize operational burden. Self-hosted solutions like Kong and Nginx give you more flexibility but require you to manage uptime, scaling, and configuration yourself.`,
		},
	],
};

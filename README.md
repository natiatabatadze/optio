# Optio — Real-Time Customer Segmentation Engine

A full-stack application that segments customers into dynamic and static groups, recalculates membership in real time as customer data changes, and streams live updates to the browser over WebSocket.

---

## Table of Contents

- [Description](#description)
- [Prerequisites](#prerequisites)
- [Setup & Run](#setup--run)
- [Seed Data](#seed-data)
- [Architecture](#architecture)
  - [System Overview](#system-overview)
  - [Segment Types](#segment-types)
  - [Dependency Graph & Topological Sort](#dependency-graph--topological-sort)
  - [Debounced Batch Processing Pipeline](#debounced-batch-processing-pipeline)
  - [WebSocket Real-Time Updates](#websocket-real-time-updates)
  - [Static Segment Snapshots](#static-segment-snapshots)
- [Architectural Decisions](#architectural-decisions)

---

## Description

Optio is a customer segmentation system built to demonstrate how a real-world CRM might handle rule-based and manually curated customer segments at scale.

**The core problem it solves:** when thousands of customer records change simultaneously (bulk imports, bulk edits, nightly batch jobs), you need segment membership to stay accurate without hammering the database on every single update. At the same time, a UI watching those segments should see live membership counts and delta feeds without polling.

Optio addresses this with three interconnected mechanisms:

1. **A dependency-aware rules engine** — segments can depend on other segments (intersection logic), and the evaluation order is determined by a topological sort of the dependency graph. This means "VIP at Risk" (customers who are both VIP and inactive) is always computed after both "VIP Customers" and "Risk Group" are resolved.

2. **A Redis-backed debounced batch processor** — instead of recalculating segments on every customer update, changes are collected into a Redis set. A scheduler fires every second, waits for a 3-second quiet window, then processes the accumulated IDs in 500-customer chunks. This collapses 20,000 individual update events into a handful of bulk recalculations.

3. **A buffered WebSocket gateway** — segment deltas (members added/removed) are accumulated in memory for 1 second and then emitted as a single `segments.batch` event to all connected browsers, preventing the frontend from being flooded with thousands of individual messages.

---

## Prerequisites

| Requirement | Version |
|-------------|---------|
| Docker Desktop | 24+ |
| Node.js | 20+ |
| npm | 10+ |

All infrastructure (MongoDB, Redis, RabbitMQ) runs in Docker.

---

## Setup & Run

### Option A — Full stack in Docker (recommended)

```bash
# Clone and enter the project
git clone <repo-url>
cd optio

# Build and start everything
docker compose up --build

# Frontend → http://localhost:4200
# Backend  → http://localhost:3000
# RabbitMQ management → http://localhost:15672 (guest/guest)
```

### Option B — Infrastructure in Docker, services local (for development)

```bash
# Start only MongoDB, Redis, RabbitMQ
docker compose -f docker-compose.infra.yml up -d

# Backend
cd backend
npm install
npm run start:dev

# Frontend (new terminal)
cd frontend
npm install
npm start
```

**Backend environment** — create `backend/.env.local`:
```env
MONGODB_URI=mongodb://localhost:27017/optio
REDIS_HOST=localhost
REDIS_PORT=6379
RABBITMQ_URL=amqp://localhost:5672
```

---

## Seed Data

Once the app is running, click **"Seed All Data"** in the simulation bar at the top. This creates:

**5 segments:**
| Segment | Type | Logic |
|---------|------|-------|
| Active Buyers | Dynamic | Last transaction < 30 days ago |
| VIP Customers | Dynamic | Total spent > ₾5,000 |
| Risk Group | Dynamic | Last transaction > 90 days ago AND has transactions |
| VIP at Risk | Dynamic | Intersection of VIP Customers ∩ Risk Group |
| March Campaign | Static | Manually managed frozen list |

**10 demo customers** with varying spend levels and transaction histories that immediately populate the above segments.

To simulate scale, use the simulation bar buttons:
- **Add 20K Customers** — bulk inserts 20,000 customers and recalculates all segments
- **Edit 20K Customers** — bulk updates customer data and triggers the debounced batch pipeline

---

## Architecture

### System Overview

```mermaid
graph TB
    subgraph Browser
        FE[Angular 21<br/>Signals + Socket.io]
    end

    subgraph Backend ["Backend (NestJS 11)"]
        API[REST API<br/>:3000]
        SEG[Segments Service<br/>Rules Engine + Graph]
        BATCH[Batch Scheduler<br/>1s cron + 3s debounce]
        GW[WebSocket Gateway<br/>Socket.io]
        EVENTS[Events Service]
    end

    subgraph Infra ["Infrastructure"]
        MONGO[(MongoDB 7<br/>customers, segments,<br/>memberships, deltas)]
        REDIS[(Redis 7<br/>dirty flag<br/>customer ID set<br/>debounce timer)]
        RMQ[RabbitMQ 3<br/>async event bus]
    end

    FE -->|HTTP REST| API
    FE <-->|WebSocket ws://| GW
    API --> SEG
    SEG --> MONGO
    SEG --> EVENTS
    EVENTS --> RMQ
    EVENTS --> GW
    GW -->|segments.batch| FE
    BATCH -->|every 1s| REDIS
    BATCH --> SEG
    SEG --> REDIS
```

---

### Segment Types

```mermaid
flowchart LR
    subgraph Dynamic
        D1[Rules Engine<br/>evaluates on every<br/>customer change]
        D2[Topological sort<br/>ensures deps resolve<br/>before dependents]
        D1 --> D2
    end

    subgraph Static
        S1[Manually curated<br/>member list]
        S2[Snapshot freezes<br/>customer data<br/>at save time]
        S1 --> S2
    end

    Dynamic -->|recalculate| MemberSet[(Membership<br/>Collection)]
    Static -->|Edit Members<br/>or Refresh Snapshot| MemberSet
```

**Dynamic segments** are re-evaluated automatically whenever relevant customers change. Their membership is always current.

**Static segments** are frozen lists. Membership only changes when you explicitly use "Edit Members" (pick customers manually) or "Refresh Snapshot" (re-reads current customer data for the same member IDs). The segment panel shows data as of the last snapshot, not today's live values.

---

### Dependency Graph & Topological Sort

Segments can intersect with other segments using `dependsOn`. The evaluation engine builds a directed acyclic graph and computes a topological order so that every dependency is resolved before its dependent.

```mermaid
graph TD
    AB[Active Buyers<br/>lastTxn < 30d]
    VIP[VIP Customers<br/>totalSpent > 5000]
    RG[Risk Group<br/>lastTxn > 90d AND txns > 0]
    VAR[VIP at Risk<br/>VIP ∩ Risk Group]
    MC[March Campaign<br/>static]

    VIP --> VAR
    RG  --> VAR
```

**Evaluation order produced by topoSort:** `Active Buyers → VIP Customers → Risk Group → VIP at Risk → March Campaign`

`VIP at Risk` is always evaluated last among the dynamic segments because it depends on the results of both `VIP Customers` and `Risk Group`. The graph engine throws if a cycle is detected.

**Rule operators supported:** `>` `≥` `<` `≤` `=` `≠`

**Fields available:** `lastTransactionDate` (days ago), `totalSpent`, `transactionCount`, `isActive`

---

### Debounced Batch Processing Pipeline

The core performance mechanism. Without this, updating 20,000 customers would trigger 20,000 individual segment recalculations.

```mermaid
sequenceDiagram
    participant API as REST API
    participant BS as BatchService
    participant Redis
    participant Sched as BatchScheduler
    participant SEG as SegmentsService

    API->>BS: enqueueCustomerUpdates([id1..idN])
    BS->>Redis: SADD batch:customers id1..idN
    BS->>Redis: SET batch:last_event_ts now
    BS->>Redis: SET batch:dirty 1

    Note over Sched: fires every 1 second

    Sched->>Redis: GET batch:dirty
    alt not dirty
        Sched-->>Sched: skip tick
    else dirty
        Sched->>Redis: GET batch:last_event_ts
        alt elapsed less than 3000ms
            Sched-->>Sched: still in debounce window, skip
        else elapsed 3000ms or more
            Sched->>Redis: SET batch:lock TTL 10s
            Sched->>Redis: SMEMBERS batch:customers
            Redis-->>Sched: [id1, id2 .. idN]
            Sched->>Redis: DEL batch:dirty batch:customers
            loop for each chunk of 500
                Sched->>SEG: recalculateForChunk(chunk)
                SEG-->>Sched: deltas emitted
            end
            Sched->>Redis: DEL batch:lock
        end
    end
```

**Why 3 seconds?** Long enough to absorb a full 20K bulk-update burst (which takes ~1–2s to enqueue) while being short enough to feel responsive for manual single-customer actions.

**Why Redis Set (SADD) instead of a list/queue?** Sets deduplicate automatically. If the same customer is updated 50 times before the window closes, they appear once in the batch. This is crucial for bulk operations that touch the same records repeatedly.

**Why 500-customer chunks?** MongoDB `find({ id: { $in: [...] } })` performs well up to a few hundred IDs. Chunking also provides incremental progress logging and prevents a single oversized query from timing out.

---

### WebSocket Real-Time Updates

Segment recalculations emit deltas (which customers joined or left each segment). Rather than broadcasting one WebSocket message per customer per segment — which could be thousands per second during a bulk recalc — the gateway buffers for 1 second and emits a single batch.

```mermaid
sequenceDiagram
    participant SEG as SegmentsService
    participant EVENTS as EventsService
    participant RMQ as RabbitMQ
    participant GW as SegmentsGateway
    participant FE as Angular Frontend

    SEG->>EVENTS: emitSegmentUpdated(segId, added, removed)
    EVENTS->>RMQ: publish segment.updated
    EVENTS->>GW: emitSegmentUpdate(segId, added, removed)
    GW->>GW: buffer delta in memory map

    Note over GW: accumulates for up to 1s

    GW->>FE: emit segments.batch [segmentId, added, removed, ts]
    FE->>FE: update memberCount signal
    FE->>FE: emit deltaEvents$ to subscribers
    FE->>FE: refresh detail panel if selected segment changed
```

**Two event paths exist intentionally:**
- **RabbitMQ** — durable, survives backend restarts, intended for downstream consumers (e.g. a campaign service that acts on segment membership changes)
- **WebSocket** — ephemeral, low-latency, for live UI updates only

---

### Static Segment Snapshots

Static segment membership and customer data are stored together in the membership collection at freeze time. This means the segment panel continues to show the data as it was when you last saved — even if customer spend, transaction counts, or activity status have since changed.

```mermaid
flowchart TD
    A[User clicks<br/>Edit Members] --> B[Select customer IDs]
    B --> C[Apply Changes<br/>PATCH /segments/:id/members]
    C --> D[Fetch current customer data<br/>for selected IDs]
    D --> E[freezeStaticSnapshot<br/>stores membership + snapshotData]
    E --> F[Members panel shows<br/>frozen customer data]

    G[Customer data changes<br/>bulk update, transaction, etc.] --> H[Dynamic segments<br/>recalculate immediately]
    G --> I[Static segments<br/>unaffected — frozen data intact]

    J[User clicks<br/>Refresh Snapshot] --> K[Re-fetch current customer<br/>data for same member IDs]
    K --> L[Re-freeze with<br/>current data]
    L --> F
```

---

## Architectural Decisions

### 1. Redis-backed debounce over event queue

**Decision:** Accumulate dirty customer IDs in a Redis Set with a timestamp-based debounce rather than processing each update event individually.

**Why:** A bulk import of 20,000 customers fires 20,000 update events nearly simultaneously. Processing each synchronously would serialize 20,000 MongoDB aggregations — taking minutes. The Redis Set approach collapses the entire burst into one batch of 40 × 500-customer chunks, completing in seconds.

**Alternative considered:** A proper message queue (RabbitMQ consumer per update). Rejected because ordering guarantees and per-message delivery semantics are unnecessary here — we only care about the final state, not the sequence of changes. A set with a quiet-window timer is simpler and more efficient for this pattern.

**Trade-off:** Events that arrive within the 3-second window are coalesced — you lose fine-grained event granularity. Acceptable here because segment membership is a derived view, not an event log.

---

### 2. Topological sort for segment evaluation order

**Decision:** Build an in-memory dependency graph and topologically sort segments before evaluating them.

**Why:** Segment `VIP at Risk` is defined as the intersection of `VIP Customers` and `Risk Group`. If those segments haven't been evaluated yet when `VIP at Risk` runs, you'd be intersecting stale data. Topological sort guarantees parents always precede children.

**Alternative considered:** Repeated passes until stable (iterative convergence). Rejected because it's O(n²) and harder to reason about. Topological sort is O(V + E) and makes the execution order deterministic and inspectable.

**Trade-off:** The graph must be acyclic. Cycles are detected at build time and rejected with an error. This is a reasonable constraint — a segment that depends on itself is semantically meaningless.

---

### 3. Chunk-based incremental recalculation

**Decision:** `recalculateForChunk()` evaluates only the customers in the current chunk against all segments, rather than re-evaluating every customer.

**Why:** When only 500 customers changed, recomputing membership for all 20,000+ customers is wasteful. The chunk approach computes the delta for just the affected customers, merges the result into the existing membership set, and emits only real changes.

**Alternative considered:** Full recalculation every time (`recalculateAll`). Still available and used for initial seed and manual recalculate. Chunk-based recalc is used by the batch pipeline for incremental updates.

**Trade-off:** The chunk approach can miss cross-customer interactions (e.g., "top 10 spenders" — a relative ranking). The current rule set (threshold comparisons only) is purely per-customer, so this limitation doesn't apply. Adding relative rules in future would require switching back to full recalculation.

---

### 4. In-memory delta buffering in the WebSocket gateway

**Decision:** Buffer segment delta events in a `Map` for 1 second before emitting a single `segments.batch` to all clients.

**Why:** A 20K customer bulk recalculation emits hundreds of segment delta events in under a second. Broadcasting each as a separate WebSocket message would send hundreds of frames to every connected browser simultaneously, overwhelming slow connections and causing the UI to re-render on every frame.

**Alternative considered:** Throttle on the client side (debounce Angular signal updates). Rejected because this pushes the problem to every client independently. Server-side batching solves it once for all clients.

**Trade-off:** UI updates are delayed by up to 1 second. For a segmentation dashboard (not a trading terminal), this is imperceptible.

---

### 5. Static segments with frozen customer data

**Decision:** When a static segment is saved, the full customer data snapshot (spend, transaction count, active status) is stored inside the membership record alongside the customer ID.

**Why:** Static segments represent a point-in-time targeting list — e.g., "everyone who qualified for the March campaign on 1 March." If a customer was VIP on that date but has since churned, the campaign list should still reflect March 1st reality. Serving live customer data would silently corrupt historical accuracy.

**Alternative considered:** Store only customer IDs and always join live. Simpler schema, but means the segment panel shows today's data for a list that was frozen months ago — misleading for campaign analysis.

**Trade-off:** Storage cost. Each frozen membership document stores a full customer object (~300 bytes). For 10,000-member static segments this is ~3MB per snapshot — acceptable.

---

### 6. Angular Signals for segment state, Observables for event streams

**Decision:** `segments` is an Angular Signal (mutable, synchronous). `deltaEvents$` and `campaignActions$` are RxJS Subjects (push-based streams).

**Why:** Signals are the right tool for state that multiple components read and display (segment list, member counts). The template binding is simpler and change detection is fine-grained. Event streams (WebSocket deltas, campaign log entries) are naturally sequential and benefit from RxJS operators (buffer, filter, map).

**Alternative considered:** All RxJS (BehaviorSubject for everything). Would work but adds ceremony (async pipe, subscription management) for what is essentially a shared mutable list.

**Trade-off:** Mixed paradigm increases cognitive overhead for contributors new to the codebase. The boundary rule is simple: state = Signal, stream = Observable.

---

### End-to-End Data Flow

The full pipeline from a customer data change to a live UI update:

```mermaid
flowchart TB
    subgraph Input["Data Change Layer"]
        A[Customer Data Change<br/>API / Bulk Import / UI Edit]
    end

    subgraph Batch["Batching and Debounce Layer"]
        B1[Redis Set<br/>Dirty Customer IDs]
        B2[Debounce Timer<br/>3s Quiet Window]
        B3[Batch Scheduler<br/>Every 1s Cron]
        B4[Chunk Splitter<br/>500 IDs per batch]
    end

    subgraph Engine["Segment Evaluation Engine"]
        C1[Segment Evaluator<br/>Rules Engine]
        C2[Dependency Graph<br/>Topological Sort]
        C3[Delta Calculator<br/>Added / Removed Members]
    end

    subgraph Events["Event Distribution Layer"]
        D1[WebSocket Gateway<br/>1s Buffer]
        D2[RabbitMQ Event Bus]
    end

    subgraph Consumers["Downstream Consumers"]
        E1[Frontend UI<br/>Live Dashboard]
        E2[Campaign Service<br/>Marketing / Automation]
    end

    A --> B1
    B1 --> B2
    B2 --> B3
    B3 --> B4
    B4 --> C2
    C2 -->|evaluation order| C1
    C1 --> C3
    C3 --> D1
    C3 --> D2
    D1 -->|segments.batch| E1
    D2 -->|segment.updated| E2
```


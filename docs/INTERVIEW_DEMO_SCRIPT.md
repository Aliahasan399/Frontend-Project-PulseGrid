# PulseGrid — Live Demonstration Script (5–7 minutes)

Open the public URL before the interview: <https://aliahasan399.github.io/Frontend-Project-PulseGrid/>  
Use Chrome or Edge desktop for the best view. All data is simulated; say so early.

---

## Minute 0–1 — Product introduction

**Say:** “PulseGrid is a frontend-only observability workspace. It simulates a small financial market and seven infrastructure services, then shows them in one monitoring console. The interesting part isn’t the dashboard — it’s how the data moves: a Web Worker generates and aggregates the stream, and React only receives compact snapshots. There is no backend, no API key and no real exchange data.”

**Do:** On the Command Center, point at the top bar: **Live · ~1,200/s**, the **SIMULATED** labels, and the scenario briefing card.

**If asked why frontend-only:** “It forces the hard parts — concurrency, bounded memory, rendering budget — into the browser where they can be demonstrated and measured on any machine.”

---

## Minute 1–2 — Command Center

**Do & say:**
- Point at the KPI cards: monitored instruments, active services, processed throughput, health score, active alerts, open incidents.
- Hover the **System pulse** chart and switch metric (Market index → Throughput → P95 latency) and range (15m → 1H). Explain the 24 h baseline is seeded synthetic history with the live worker snapshot overlaid.
- Click **Pause** in the top bar, then **Resume**. Note the status pill changes and the stream stops updating.
- Briefly mention **Customize**: widgets can be hidden and reordered and the layout persists in localStorage.
- Open **Ctrl+K** and type `payments` — show the command palette searching services, then press Escape. (Optional; 15 seconds.)

---

## Minute 2–3 — Infrastructure and Stream Explorer

**Do:**
1. Go to **Infrastructure Observatory**. Click **Traffic Spike** in the scenario lab. Watch fleet CPU, P95 latency and queue depth rise together in the charts; point at service statuses changing.
2. Open **Stream Explorer** from the sidebar. Show the counter strip: Generated/s, Processed/s, Delivered/s, Coalesced, Dropped, buffer utilisation.
3. Scroll a little: “Only the visible rows are in the DOM — this is virtualised with TanStack Virtual; there are thousands of retained events behind it.”
4. Type `request.failed` in search or select severity **error**. Click **Inspect** on a row. Point at the structured fields and the **Raw JSON** block. Close the drawer.

**Say:** “The worker processes every generated event, but only a bounded sample reaches the UI thread. Generated, delivered, coalesced and dropped are different counters.”

---

## Minute 3–4 — Alert and incident workflow

**Do:**
1. Go to **Alert Center**. Wait for a real generated alert (the Traffic Spike scenario triggers the Payments API P95 rule, usually within seconds). Point at the alert: rule name, metric value, threshold, status.
2. Click **Acknowledge**.
3. Go to **Incident Management**. The rule auto-opened a linked incident. Click it. Show the linked alert panel and timeline.
4. Assign owner **Maya Chen**, type a note and **Add note**, click **Move to Identified**, **Move to Monitoring**, then **Resolve incident** in the drawer footer.
5. Mention: alert rules have cooldown and sustained-duration timers; incidents persist to IndexedDB immediately; refresh the page if you want to prove persistence (keep this optional — it costs ~5 seconds).

**Say:** “Rules are evaluated on the main thread per snapshot, not per event. Each rule has an evaluation window, a sustained duration for ‘remains above’ conditions, and a cooldown.”

---

## Minute 4–5 — Performance Laboratory

**Do:**
- Go to **Performance Laboratory**.
- Leave **Optimized worker**, 10,000 events/sec, 5 seconds, 100 ms publication. Click **Start optimized run**.
- While it runs or after completion, point at: Requested rate, Generated/Processed rate, Dropped events, Aggregated updates/sec, and the **Publish → handler latency** card.
- Mention the labels: “Requested is what I asked for; generated and processed are what the worker actually counted. Publish→handler measures worker publication epoch to the main-thread message handler and excludes paint — it is not a screen-presentation timestamp. The frame figure is rAF callback cadence; headless Chrome emits around 75 Hz even on a blank page.”
- If time permits, switch to **Naive main thread** (rate automatically drops to the 1,000/s cap for safety) and start a run; compare the history rows. Or simply point at the saved history and **Export JSON**.

---

## Minute 5–7 — Architecture and engineering decisions

Use the **Engineering Showcase** page (sidebar → Engineering Showcase) or the README diagram while talking.

**Why Web Workers?** “Generation, validation and aggregation are CPU work. Putting them in a worker keeps the main thread free for input and rendering. The benchmark worker is separate so a stress run can be terminated independently.”

**Why not React state per event?** “At 10k events a second React would reconcile ten thousand times a second. The worker publishes one snapshot every 50–500 ms. `StreamService` is an external store consumed with `useSyncExternalStore`, so React renders once per snapshot. That’s also why Stream Explorer shows a bounded sample.”

**Why virtualisation?** “The retained event buffer is up to 8,000 rows. Virtualisation keeps the DOM at roughly viewport height plus overscan; scrolling stays smooth and DOM node count doesn’t grow with the buffer.”

**How is memory bounded?** “Typed-array ring buffers for numeric history, fixed caps for candles, service history, live aggregates, events, alerts and benchmark samples; the worker caps backlog at 250 ms of requested work and counts anything it sheds as dropped.”

**How do charts update?** “Lightweight Charts keeps one chart instance per symbol and calls `series.update()` only when the active bar changes. ECharts keeps a stable instance and calls `setOption`. Both use Canvas.”

**What are the trade-offs?** “Main-thread views update at snapshot cadence rather than per event; events are sampled; WebSocket overload protection is application-level because browsers have no transport backpressure; the benchmark is a lightweight synthetic workload, so 100k/s doesn’t generalise to real telemetry.”

**Close:** “If I had more time, the first next step is response-level security headers on a host that supports them, plus long soak tests and real Safari/NVDA passes. All of that is listed in the known limitations.”

---

## Quick recovery notes

- If the alert hasn’t fired yet: re-select **Traffic Spike** on Command Center, wait 5–10 seconds, then open Alert Center. The rule requires 3 seconds above 480 ms P95.
- If a modal/drawer is open: press Escape to close it.
- If the stream shows Paused: click the status pill or the play icon in the top bar.
- Never claim live market data, real infrastructure, backend processing or screen-paint latency.

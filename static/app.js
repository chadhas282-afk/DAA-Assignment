(function () {
  "use strict";

  const DEFAULT_STATE = {
    capacity: 15,
    depot: "Depot",
    sortCriteria: "value",
    parcels: [
      { id: "P1", weight: 5, value: 50, deadline: 2, destination: "A" },
      { id: "P2", weight: 4, value: 40, deadline: 1, destination: "C" },
      { id: "P3", weight: 6, value: 60, deadline: 3, destination: "D" },
      { id: "P4", weight: 3, value: 30, deadline: 4, destination: "B" },
      { id: "P5", weight: 7, value: 80, deadline: 1, destination: "E" },
    ],
    edges: [
      { u: "Depot", v: "A", weight: 4 },
      { u: "Depot", v: "B", weight: 2 },
      { u: "A", v: "C", weight: 5 },
      { u: "B", v: "C", weight: 8 },
      { u: "B", v: "D", weight: 10 },
      { u: "C", v: "E", weight: 2 },
      { u: "D", v: "E", weight: 3 },
    ],
  };

  const PRESET_POSITIONS = {
    Depot: { x: 95, y: 200 },
    A: { x: 255, y: 95 },
    B: { x: 255, y: 305 },
    C: { x: 435, y: 120 },
    D: { x: 435, y: 305 },
    E: { x: 605, y: 200 },
  };

  const SVG_NS = "http://www.w3.org/2000/svg";
  const SVG_W = 700;
  const SVG_H = 400;

  let state = cloneDefaults();
  let nodePositions = {};
  let lastResult = null;
  let usePythonBackend = false;
  let animFrameId = null;

  const els = {
    engineBadge: document.getElementById("engineBadge"),
    engineLabel: document.getElementById("engineLabel"),
    alertBanner: document.getElementById("alertBanner"),
    btnResetPreset: document.getElementById("btnResetPreset"),
    btnOptimize: document.getElementById("btnOptimize"),
    btnAnimateRoute: document.getElementById("btnAnimateRoute"),
    btnResetLayout: document.getElementById("btnResetLayout"),
    capacityInput: document.getElementById("capacityInput"),
    capacityRange: document.getElementById("capacityRange"),
    depotSelect: document.getElementById("depotSelect"),
    sortButtons: Array.from(document.querySelectorAll(".seg-btn")),
    parcelForm: document.getElementById("parcelForm"),
    parcelId: document.getElementById("parcelId"),
    parcelWeight: document.getElementById("parcelWeight"),
    parcelValue: document.getElementById("parcelValue"),
    parcelDeadline: document.getElementById("parcelDeadline"),
    parcelDest: document.getElementById("parcelDest"),
    parcelsBody: document.getElementById("parcelsBody"),
    parcelTotalBadge: document.getElementById("parcelTotalBadge"),
    edgeForm: document.getElementById("edgeForm"),
    edgeU: document.getElementById("edgeU"),
    edgeV: document.getElementById("edgeV"),
    edgeWeight: document.getElementById("edgeWeight"),
    edgesBody: document.getElementById("edgesBody"),
    edgeTotalBadge: document.getElementById("edgeTotalBadge"),
    nodeSuggestions: document.getElementById("nodeSuggestions"),
    networkSvg: document.getElementById("networkSvg"),
    kpiWeight: document.getElementById("kpiWeight"),
    capacityBar: document.getElementById("capacityBar"),
    kpiWeightMeta: document.getElementById("kpiWeightMeta"),
    kpiValue: document.getElementById("kpiValue"),
    kpiParcelCount: document.getElementById("kpiParcelCount"),
    kpiDistance: document.getElementById("kpiDistance"),
    kpiTourSummary: document.getElementById("kpiTourSummary"),
    kpiTime: document.getElementById("kpiTime"),
    tspSequenceChips: document.getElementById("tspSequenceChips"),
    expandedPathText: document.getElementById("expandedPathText"),
    segmentsBody: document.getElementById("segmentsBody"),
    dpHint: document.getElementById("dpHint"),
    dpTableContainer: document.getElementById("dpTableContainer"),
    dijkstraStartLabel: document.getElementById("dijkstraStartLabel"),
    dijkstraGrid: document.getElementById("dijkstraGrid"),
    sortModeLabel: document.getElementById("sortModeLabel"),
    sortedOrderList: document.getElementById("sortedOrderList"),
    cliOutput: document.getElementById("cliOutput"),
    tabButtons: Array.from(document.querySelectorAll(".tab-btn")),
    tabPanes: Array.from(document.querySelectorAll(".tab-pane")),
  };

  function cloneDefaults() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showAlert(message, isError) {
    if (!message) {
      els.alertBanner.classList.add("hidden");
      els.alertBanner.classList.remove("alert-error");
      els.alertBanner.textContent = "";
      return;
    }
    els.alertBanner.textContent = message;
    els.alertBanner.classList.remove("hidden");
    els.alertBanner.classList.toggle("alert-error", Boolean(isError));
  }

  function getGraphNodes() {
    const set = new Set();
    if (state.depot) set.add(state.depot);
    state.edges.forEach((e) => {
      set.add(e.u);
      set.add(e.v);
    });
    return Array.from(set);
  }

  function ensureNodePositions(forceReset) {
    const nodes = getGraphNodes();
    if (forceReset) {
      nodePositions = {};
    }
    const missing = [];
    nodes.forEach((n) => {
      if (!nodePositions[n]) {
        if (PRESET_POSITIONS[n]) {
          nodePositions[n] = { ...PRESET_POSITIONS[n] };
        } else {
          missing.push(n);
        }
      }
    });
    // Place newly added nodes cleanly along an ellipse avoiding overlap
    const count = missing.length;
    missing.forEach((n, idx) => {
      const angle = ((idx + 1) / (count + 1)) * Math.PI * 2 - Math.PI / 3;
      nodePositions[n] = {
        x: Math.round(SVG_W / 2 + 210 * Math.cos(angle)),
        y: Math.round(SVG_H / 2 + 135 * Math.sin(angle)),
      };
    });
  }

  // --- Local JS Algorithm Mirror (matches src/*.py exactly) ---
  function sortParcelsLocal(parcels, criteria) {
    const list = parcels.map((p) => ({ ...p }));
    if (criteria === "value") {
      return list.sort((a, b) => b.value - a.value);
    }
    if (criteria === "deadline") {
      return list.sort((a, b) => a.deadline - b.deadline);
    }
    if (criteria === "urgency") {
      return list.sort(
        (a, b) => b.value / Math.max(1, b.weight) - a.value / Math.max(1, a.weight)
      );
    }
    return list;
  }

  function solveKnapsackLocal(parcels, capacity) {
    const sorted = [...parcels].sort((a, b) => b.value - a.value);
    const n = sorted.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(capacity + 1).fill(0));

    for (let i = 1; i <= n; i += 1) {
      const p = sorted[i - 1];
      for (let w = 1; w <= capacity; w += 1) {
        if (p.weight <= w) {
          dp[i][w] = Math.max(p.value + dp[i - 1][w - p.weight], dp[i - 1][w]);
        } else {
          dp[i][w] = dp[i - 1][w];
        }
      }
    }

    let w = capacity;
    const selected = [];
    const traceCells = [[n, w]];
    const chosenRows = [];
    for (let i = n; i > 0; i -= 1) {
      if (dp[i][w] !== dp[i - 1][w]) {
        selected.push(sorted[i - 1]);
        chosenRows.push(i);
        w -= sorted[i - 1].weight;
      }
      traceCells.push([i - 1, w]);
    }
    selected.reverse();

    return {
      selected,
      totalValue: dp[n][capacity],
      dpTrace:
        capacity <= 60 && n <= 30
          ? {
              orderedIds: sorted.map((p) => p.id),
              dp,
              traceCells,
              chosenRows,
            }
          : null,
    };
  }

  function buildAdjList(edges, depot) {
    const adj = {};
    if (depot) adj[depot] = [];
    edges.forEach((e) => {
      if (!adj[e.u]) adj[e.u] = [];
      if (!adj[e.v]) adj[e.v] = [];
      adj[e.u].push({ node: e.v, weight: e.weight });
      adj[e.v].push({ node: e.u, weight: e.weight });
    });
    return adj;
  }

  function dijkstraLocal(adj, startNode) {
    const distances = {};
    const parents = {};
    Object.keys(adj).forEach((node) => {
      distances[node] = Infinity;
    });
    distances[startNode] = 0;

    // Simple binary-free min-selection suitable for interactive graph sizes
    const visited = new Set();
    const nodes = Object.keys(distances);
    while (visited.size < nodes.length) {
      let current = null;
      let bestDist = Infinity;
      for (const n of nodes) {
        if (!visited.has(n) && distances[n] < bestDist) {
          bestDist = distances[n];
          current = n;
        }
      }
      if (current === null) break;
      visited.add(current);
      for (const edge of adj[current] || []) {
        const cand = distances[current] + edge.weight;
        if (cand < distances[edge.node]) {
          distances[edge.node] = cand;
          parents[edge.node] = current;
        }
      }
    }
    return { distances, parents };
  }

  function reconstructPath(parents, start, end) {
    if (start === end) return [start];
    const path = [];
    let cur = end;
    while (cur !== undefined) {
      path.push(cur);
      if (cur === start) break;
      cur = parents[cur];
    }
    path.reverse();
    return path[0] === start ? path : [];
  }

  function nearestNeighborTspLocal(adj, startNode, deliveryNodes) {
    const unvisited = new Set(deliveryNodes);
    unvisited.delete(startNode);
    let current = startNode;
    const tour = [startNode];
    const segments = [];
    let totalDistance = 0;

    while (unvisited.size > 0) {
      const { distances, parents } = dijkstraLocal(adj, current);
      let nextNode = null;
      let minDist = Infinity;
      for (const candidate of unvisited) {
        const d = distances[candidate] ?? Infinity;
        if (d < minDist) {
          minDist = d;
          nextNode = candidate;
        }
      }
      if (nextNode === null || !Number.isFinite(minDist)) break;
      const path = reconstructPath(parents, current, nextNode);
      segments.push({ from: current, to: nextNode, path, distance: minDist });
      totalDistance += minDist;
      tour.push(nextNode);
      unvisited.delete(nextNode);
      current = nextNode;
    }

    const back = dijkstraLocal(adj, current);
    const returnDist = back.distances[startNode] ?? 0;
    const returnPath = reconstructPath(back.parents, current, startNode);
    if (tour.length > 0) {
      segments.push({
        from: current,
        to: startNode,
        path: returnPath,
        distance: Number.isFinite(returnDist) ? returnDist : null,
      });
    }
    totalDistance += Number.isFinite(returnDist) ? returnDist : 0;
    tour.push(startNode);

    const expandedPath = tour.length ? [tour[0]] : [];
    segments.forEach((seg) => {
      if (seg.path.length > 1) {
        expandedPath.push(...seg.path.slice(1));
      }
    });

    return { tour, tourDistance: totalDistance, segments, expandedPath };
  }

  function runOptimizationLocal(payload) {
    const t0 = performance.now();
    const sortedParcels = sortParcelsLocal(payload.parcels, payload.sortCriteria);
    const knapsack = solveKnapsackLocal(payload.parcels, payload.capacity);
    const selectedIds = knapsack.selected.map((p) => p.id);
    const adj = buildAdjList(payload.edges, payload.depot);
    const depotInfo = dijkstraLocal(adj, payload.depot);

    const destinations = Array.from(
      new Set(knapsack.selected.map((p) => p.destination))
    ).sort();

    const reachable = [];
    const unreachable = [];
    destinations.forEach((dest) => {
      if (adj[dest] && Number.isFinite(depotInfo.distances[dest])) {
        reachable.push(dest);
      } else {
        unreachable.push(dest);
      }
    });

    const tsp = nearestNeighborTspLocal(adj, payload.depot, reachable);
    const t1 = performance.now();

    const depotDistances = {};
    Object.keys(depotInfo.distances).forEach((k) => {
      depotDistances[k] = Number.isFinite(depotInfo.distances[k])
        ? depotInfo.distances[k]
        : null;
    });

    return {
      engine: "js",
      capacity: payload.capacity,
      depot: payload.depot,
      sortCriteria: payload.sortCriteria,
      sortedParcels,
      selectedParcels: knapsack.selected,
      selectedIds,
      totalValue: knapsack.totalValue,
      totalWeight: knapsack.selected.reduce((sum, p) => sum + p.weight, 0),
      destinations,
      unreachableDestinations: unreachable,
      tour: tsp.tour,
      tourDistance: tsp.tourDistance,
      segments: tsp.segments,
      expandedPath: tsp.expandedPath,
      depotDistances,
      executionMs: Number((t1 - t0).toFixed(4)),
      dpTrace: knapsack.dpTrace,
    };
  }

  // --- Optimization Orchestrator ---
  async function runOptimization() {
    stopAnimation();
    const capacity = Math.max(0, Math.min(5000, parseInt(state.capacity, 10) || 0));
    state.capacity = capacity;

    const payload = {
      capacity,
      depot: state.depot,
      sortCriteria: state.sortCriteria,
      parcels: state.parcels,
      edges: state.edges,
    };

    let result = null;
    if (usePythonBackend) {
      try {
        const res = await fetch("/api/optimize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          showAlert(data.error || "Optimization failed on backend.", true);
          return;
        }
        result = data;
      } catch (_err) {
        setBackendMode(false);
        result = runOptimizationLocal(payload);
      }
    } else {
      result = runOptimizationLocal(payload);
    }

    lastResult = result;
    if (result.unreachableDestinations && result.unreachableDestinations.length > 0) {
      showAlert(
        `Unreachable delivery destinations from ${result.depot}: ${result.unreachableDestinations.join(", ")}. Connect them in the Road Network to include them in the route.`,
        false
      );
    } else {
      showAlert("", false);
    }
    renderAll();
  }

  function setBackendMode(isPython) {
    usePythonBackend = isPython;
    els.engineBadge.classList.toggle("engine-python", isPython);
    els.engineBadge.classList.toggle("engine-local", !isPython);
    els.engineLabel.textContent = isPython
      ? "Python Backend Active"
      : "Standalone JS Engine";
  }

  async function detectBackend() {
    if (window.location.protocol === "file:") {
      setBackendMode(false);
      return;
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 800);
      const res = await fetch("/api/health", { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        setBackendMode(true);
        return;
      }
    } catch (_err) {
      // Fall back silently to JS engine
    }
    setBackendMode(false);
  }

  // --- Rendering ---
  function renderAll() {
    ensureNodePositions(false);
    renderNodeControls();
    renderParcelsTable();
    renderEdgesTable();
    renderKpis();
    renderGraph();
    renderRouteBreakdown();
    renderDpTable();
    renderDijkstraAndSort();
    renderCliOutput();
  }

  function renderNodeControls() {
    const nodes = getGraphNodes();
    if (!nodes.includes(state.depot) && nodes.length > 0) {
      state.depot = nodes[0];
    }
    els.depotSelect.innerHTML = nodes
      .map(
        (n) =>
          `<option value="${escapeHtml(n)}" ${n === state.depot ? "selected" : ""}>${escapeHtml(n)}</option>`
      )
      .join("");
    els.nodeSuggestions.innerHTML = nodes
      .map((n) => `<option value="${escapeHtml(n)}"></option>`)
      .join("");

    els.capacityInput.value = state.capacity;
    els.capacityRange.value = Math.min(50, Math.max(1, state.capacity));
    els.sortButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.sort === state.sortCriteria);
    });
  }

  function renderParcelsTable() {
    const selectedSet = new Set(lastResult ? lastResult.selectedIds : []);
    const displayParcels = lastResult
      ? lastResult.sortedParcels
      : sortParcelsLocal(state.parcels, state.sortCriteria);

    els.parcelTotalBadge.textContent = `${state.parcels.length} parcel${state.parcels.length === 1 ? "" : "s"}`;

    if (displayParcels.length === 0) {
      els.parcelsBody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-subtle);">No parcels added. Add a parcel above to optimize cargo.</td></tr>`;
      return;
    }

    els.parcelsBody.innerHTML = displayParcels
      .map((p) => {
        const isSelected = selectedSet.has(p.id);
        const ratio = (p.value / Math.max(1, p.weight)).toFixed(1);
        return `
          <tr class="${isSelected ? "row-selected" : "row-skipped"}">
            <td><span class="status-pill ${isSelected ? "status-selected" : "status-skipped"}">${isSelected ? "SELECTED" : "SKIPPED"}</span></td>
            <td><strong>${escapeHtml(p.id)}</strong></td>
            <td>${p.weight} kg</td>
            <td>${p.value}</td>
            <td>${ratio}</td>
            <td>D${p.deadline}</td>
            <td><span class="node-chip">${escapeHtml(p.destination)}</span></td>
            <td><button type="button" class="btn-icon" data-del-parcel="${escapeHtml(p.id)}" title="Remove parcel">✕</button></td>
          </tr>
        `;
      })
      .join("");
  }

  function renderEdgesTable() {
    els.edgeTotalBadge.textContent = `${state.edges.length} road${state.edges.length === 1 ? "" : "s"}`;
    if (state.edges.length === 0) {
      els.edgesBody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-subtle);">No roads defined.</td></tr>`;
      return;
    }
    els.edgesBody.innerHTML = state.edges
      .map(
        (e, idx) => `
          <tr>
            <td><span class="node-chip">${escapeHtml(e.u)}</span></td>
            <td><span class="node-chip">${escapeHtml(e.v)}</span></td>
            <td>${e.weight} km</td>
            <td><button type="button" class="btn-icon" data-del-edge="${idx}" title="Remove road">✕</button></td>
          </tr>
        `
      )
      .join("");
  }

  function renderKpis() {
    if (!lastResult) return;
    const cap = Math.max(1, lastResult.capacity);
    const pct = Math.min(100, Math.round((lastResult.totalWeight / cap) * 100));

    els.kpiWeight.textContent = `${lastResult.totalWeight} / ${lastResult.capacity} kg`;
    els.capacityBar.style.width = `${lastResult.capacity === 0 ? 0 : pct}%`;
    els.kpiWeightMeta.textContent = `${lastResult.capacity === 0 ? 0 : pct}% capacity utilization`;

    els.kpiValue.textContent = `${lastResult.totalValue}`;
    els.kpiParcelCount.textContent = `${lastResult.selectedParcels.length} of ${state.parcels.length} parcels loaded`;

    els.kpiDistance.textContent =
      lastResult.tourDistance !== null ? `${lastResult.tourDistance} km` : "N/A";
    els.kpiTourSummary.textContent = lastResult.tour.join(" → ");
    els.kpiTime.textContent = `${Number(lastResult.executionMs).toFixed(4)} ms`;
  }

  function createSvgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  }

  function edgeKey(a, b) {
    return a < b ? `${a}::${b}` : `${b}::${a}`;
  }

  function renderGraph() {
    const svg = els.networkSvg;
    svg.innerHTML = "";

    const activeEdgeKeys = new Set();
    const activeDirectedPairs = [];
    if (lastResult && lastResult.expandedPath && lastResult.expandedPath.length > 1) {
      const ep = lastResult.expandedPath;
      for (let i = 0; i < ep.length - 1; i += 1) {
        activeEdgeKeys.add(edgeKey(ep[i], ep[i + 1]));
        activeDirectedPairs.push([ep[i], ep[i + 1], i + 1]);
      }
    }

    const defs = createSvgEl("defs");
    const marker = createSvgEl("marker", {
      id: "arrowHead",
      viewBox: "0 0 10 10",
      refX: 8,
      refY: 5,
      markerWidth: 6,
      markerHeight: 6,
      orient: "auto-start-reverse",
    });
    marker.appendChild(createSvgEl("path", { d: "M 0 1.5 L 9 5 L 0 8.5 z", fill: "#2563eb" }));
    defs.appendChild(marker);
    svg.appendChild(defs);

    const edgesLayer = createSvgEl("g");
    const routeLayer = createSvgEl("g");
    const labelsLayer = createSvgEl("g");
    const nodesLayer = createSvgEl("g");
    const courierLayer = createSvgEl("g", { id: "courierLayer" });

    // Base road edges
    state.edges.forEach((edge) => {
      const p1 = nodePositions[edge.u];
      const p2 = nodePositions[edge.v];
      if (!p1 || !p2) return;

      const isActive = activeEdgeKeys.has(edgeKey(edge.u, edge.v));
      edgesLayer.appendChild(
        createSvgEl("line", {
          x1: p1.x,
          y1: p1.y,
          x2: p2.x,
          y2: p2.y,
          class: isActive ? "edge-active" : "edge-base",
        })
      );

      // Weight pill at midpoint
      const mx = (p1.x + p2.x) / 2;
      const my = (p1.y + p2.y) / 2;
      const pill = createSvgEl("rect", {
        x: mx - 16,
        y: my - 10,
        width: 32,
        height: 20,
        rx: 6,
        fill: isActive ? "#eff6ff" : "#ffffff",
        stroke: isActive ? "#93c5fd" : "#cbd5e1",
        "stroke-width": 1.2,
      });
      const txt = createSvgEl("text", {
        x: mx,
        y: my + 4,
        "text-anchor": "middle",
        "font-size": 11,
        "font-weight": 700,
        fill: isActive ? "#1d4ed8" : "#475569",
        "font-family": "ui-monospace, monospace",
      });
      txt.textContent = `${edge.weight}k`;
      labelsLayer.appendChild(pill);
      labelsLayer.appendChild(txt);
    });

    // Animated directional overlay for traversed path segments
    activeDirectedPairs.forEach(([u, v]) => {
      const p1 = nodePositions[u];
      const p2 = nodePositions[v];
      if (!p1 || !p2) return;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.hypot(dx, dy) || 1;
      const pad = 25;
      if (len <= pad * 2) return;
      const sx = p1.x + (dx / len) * pad;
      const sy = p1.y + (dy / len) * pad;
      const ex = p2.x - (dx / len) * pad;
      const ey = p2.y - (dy / len) * pad;
      routeLayer.appendChild(
        createSvgEl("line", {
          x1: sx,
          y1: sy,
          x2: ex,
          y2: ey,
          class: "edge-route-dash",
          "marker-end": "url(#arrowHead)",
        })
      );
    });

    // Nodes
    const stopOrderMap = {};
    if (lastResult && lastResult.tour) {
      lastResult.tour.forEach((node, idx) => {
        if (idx > 0 && idx < lastResult.tour.length - 1 && !stopOrderMap[node]) {
          stopOrderMap[node] = idx;
        }
      });
    }
    const targetSet = new Set(lastResult ? lastResult.destinations : []);

    getGraphNodes().forEach((nodeName) => {
      const pos = nodePositions[nodeName];
      if (!pos) return;
      const isDepot = nodeName === state.depot;
      const isTarget = targetSet.has(nodeName);
      const radius = isDepot ? 24 : 20;

      const g = createSvgEl("g", { class: "graph-node", "data-node": nodeName });
      const fill = isDepot ? "#4f46e5" : isTarget ? "#059669" : "#ffffff";
      const stroke = isDepot ? "#312e81" : isTarget ? "#065f46" : "#64748b";
      const textFill = isDepot || isTarget ? "#ffffff" : "#0f172a";

      g.appendChild(
        createSvgEl("circle", {
          cx: pos.x,
          cy: pos.y,
          r: radius,
          fill,
          stroke,
          "stroke-width": 2.5,
        })
      );

      const label = createSvgEl("text", {
        x: pos.x,
        y: pos.y + 4,
        "text-anchor": "middle",
        "font-size": nodeName.length > 4 ? 10 : 12,
        "font-weight": 700,
        fill: textFill,
      });
      label.textContent = nodeName;
      g.appendChild(label);

      // Delivery stop order badge (#1, #2, ...)
      if (stopOrderMap[nodeName]) {
        const bx = pos.x + 17;
        const by = pos.y - 17;
        g.appendChild(
          createSvgEl("circle", {
            cx: bx,
            cy: by,
            r: 10,
            fill: "#2563eb",
            stroke: "#ffffff",
            "stroke-width": 2,
          })
        );
        const bText = createSvgEl("text", {
          x: bx,
          y: by + 3.5,
          "text-anchor": "middle",
          "font-size": 10,
          "font-weight": 700,
          fill: "#ffffff",
        });
        bText.textContent = stopOrderMap[nodeName];
        g.appendChild(bText);
      }

      enableNodeDrag(g, nodeName);
      nodesLayer.appendChild(g);
    });

    svg.appendChild(edgesLayer);
    svg.appendChild(routeLayer);
    svg.appendChild(labelsLayer);
    svg.appendChild(nodesLayer);
    svg.appendChild(courierLayer);
  }

  function enableNodeDrag(groupEl, nodeName) {
    groupEl.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      stopAnimation();
      const svg = els.networkSvg;
      const rect = svg.getBoundingClientRect();
      const scaleX = SVG_W / rect.width;
      const scaleY = SVG_H / rect.height;

      const onMove = (moveEv) => {
        const x = Math.max(32, Math.min(SVG_W - 32, (moveEv.clientX - rect.left) * scaleX));
        const y = Math.max(32, Math.min(SVG_H - 32, (moveEv.clientY - rect.top) * scaleY));
        nodePositions[nodeName] = { x: Math.round(x), y: Math.round(y) };
        renderGraph();
      };

      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });
  }

  function stopAnimation() {
    if (animFrameId !== null) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    const layer = document.getElementById("courierLayer");
    if (layer) layer.innerHTML = "";
  }

  function animateCourier() {
    stopAnimation();
    if (!lastResult || !lastResult.expandedPath || lastResult.expandedPath.length < 2) {
      return;
    }
    const pathNodes = lastResult.expandedPath;
    const coords = pathNodes.map((n) => nodePositions[n]).filter(Boolean);
    if (coords.length < 2) return;

    const layer = document.getElementById("courierLayer");
    if (!layer) return;

    const markerGroup = createSvgEl("g");
    markerGroup.appendChild(
      createSvgEl("circle", {
        r: 11,
        fill: "#f59e0b",
        stroke: "#ffffff",
        "stroke-width": 2.5,
      })
    );
    const icon = createSvgEl("text", {
      y: 4,
      "text-anchor": "middle",
      "font-size": 11,
      "font-weight": 800,
      fill: "#1e293b",
    });
    icon.textContent = "🚚";
    markerGroup.appendChild(icon);
    layer.appendChild(markerGroup);

    let legIdx = 0;
    let segStart = performance.now();
    const legDuration = 650;

    function step(now) {
      const t = Math.min(1, (now - segStart) / legDuration);
      const a = coords[legIdx];
      const b = coords[legIdx + 1];
      const cx = a.x + (b.x - a.x) * t;
      const cy = a.y + (b.y - a.y) * t;
      markerGroup.setAttribute("transform", `translate(${cx}, ${cy})`);

      if (t >= 1) {
        legIdx += 1;
        segStart = now;
        if (legIdx >= coords.length - 1) {
          animFrameId = null;
          return;
        }
      }
      animFrameId = requestAnimationFrame(step);
    }

    animFrameId = requestAnimationFrame(step);
  }

  function renderRouteBreakdown() {
    if (!lastResult) return;
    const tour = lastResult.tour || [];
    els.tspSequenceChips.innerHTML = tour
      .map((stop, idx) => {
        const isDepot = stop === lastResult.depot;
        const chip = `<span class="stop-chip ${isDepot ? "is-depot" : ""}">${escapeHtml(stop)}</span>`;
        return idx < tour.length - 1
          ? `${chip}<span class="stop-arrow">→</span>`
          : chip;
      })
      .join("");

    const ep = lastResult.expandedPath || [];
    els.expandedPathText.textContent = ep.length > 0 ? ep.join(" → ") : "No stops required";

    const segments = lastResult.segments || [];
    if (segments.length === 0) {
      els.segmentsBody.innerHTML = `<tr><td colspan="4" style="text-align:center;color:var(--text-subtle);">Vehicle remains at ${escapeHtml(lastResult.depot)} (no selected stops).</td></tr>`;
      return;
    }

    els.segmentsBody.innerHTML = segments
      .map(
        (seg, idx) => `
          <tr>
            <td><strong>#${idx + 1}</strong></td>
            <td>${escapeHtml(seg.from)} → ${escapeHtml(seg.to)}</td>
            <td style="font-family:var(--font-mono);">${seg.path && seg.path.length ? seg.path.map(escapeHtml).join(" → ") : "Unreachable"}</td>
            <td><strong>${seg.distance !== null ? `${seg.distance} km` : "∞"}</strong></td>
          </tr>
        `
      )
      .join("");
  }

  function renderDpTable() {
    if (!lastResult || !lastResult.dpTrace) {
      els.dpTableContainer.innerHTML = `<p class="panel-hint" style="padding:0.75rem;">DP table rendering is capped at capacity ≤ 60 kg and ≤ 30 parcels to keep the browser responsive.</p>`;
      return;
    }

    const { orderedIds, dp, traceCells, chosenRows } = lastResult.dpTrace;
    const traceSet = new Set(traceCells.map(([r, c]) => `${r}:${c}`));
    const chosenRowSet = new Set(chosenRows);
    const parcelMap = {};
    state.parcels.forEach((p) => {
      parcelMap[p.id] = p;
    });

    const cols = dp[0].length;
    let html = `<table class="dp-table"><thead><tr><th>Parcel \\ W</th>`;
    for (let w = 0; w < cols; w += 1) {
      html += `<th>${w}</th>`;
    }
    html += `</tr></thead><tbody>`;

    for (let i = 0; i < dp.length; i += 1) {
      const pId = i === 0 ? "∅ (0)" : orderedIds[i - 1];
      const p = i === 0 ? null : parcelMap[pId];
      const rowLabel = p ? `${escapeHtml(p.id)} (${p.weight}kg, v${p.value})` : "∅";
      html += `<tr><td class="dp-row-head">${rowLabel}</td>`;
      for (let w = 0; w < cols; w += 1) {
        const key = `${i}:${w}`;
        let cls = "";
        if (traceSet.has(key)) {
          cls = chosenRowSet.has(i) && dp[i][w] !== dp[i - 1][w] ? "dp-cell-chosen" : "dp-cell-trace";
        }
        html += `<td class="${cls}">${dp[i][w]}</td>`;
      }
      html += `</tr>`;
    }
    html += `</tbody></table>`;
    els.dpTableContainer.innerHTML = html;
  }

  function renderDijkstraAndSort() {
    if (!lastResult) return;
    els.dijkstraStartLabel.textContent = lastResult.depot;
    els.sortModeLabel.textContent = lastResult.sortCriteria;

    const entries = Object.entries(lastResult.depotDistances || {}).sort((a, b) => {
      const da = a[1] === null ? Infinity : a[1];
      const db = b[1] === null ? Infinity : b[1];
      return da - db;
    });
    els.dijkstraGrid.innerHTML = entries
      .map(
        ([node, dist]) => `
          <div class="dist-card">
            <div class="dist-node">${escapeHtml(node)}</div>
            <div class="dist-val">${dist === null ? "∞ (unreachable)" : `${dist} km`}</div>
          </div>
        `
      )
      .join("");

    els.sortedOrderList.innerHTML = (lastResult.sortedParcels || [])
      .map(
        (p) =>
          `<li><strong>${escapeHtml(p.id)}</strong> — Value ${p.value}, Weight ${p.weight}kg (ratio ${(p.value / Math.max(1, p.weight)).toFixed(2)}), Deadline D${p.deadline}, Dest <code>${escapeHtml(p.destination)}</code></li>`
      )
      .join("");
  }

  function renderCliOutput() {
    if (!lastResult) return;
    const lines = [
      `[Phase 2] Vehicle Capacity: ${lastResult.capacity} kg`,
      `Optimal Selected Parcels (Total Value: ${lastResult.totalValue}):`,
    ];
    lastResult.selectedParcels.forEach((p) => {
      lines.push(
        `  - Parcel ${p.id}: Weight=${p.weight}kg, Value=${p.value}, Dest=${p.destination}`
      );
    });
    lines.push("");
    lines.push("[Phase 3] Graph & Route Optimization:");
    lines.push(`  - Delivery Destinations: [${lastResult.destinations.map((d) => `'${d}'`).join(", ")}]`);
    lines.push(`  - Optimal Delivery Route: ${lastResult.tour.join(" -> ")}`);
    lines.push(`  - Total Route Distance: ${lastResult.tourDistance ?? "N/A"} km`);
    lines.push("");
    lines.push(`[Phase 4] Execution Time: ${Number(lastResult.executionMs).toFixed(4)} ms`);
    els.cliOutput.textContent = lines.join("\n");
  }

  // --- Event Bindings ---
  function bindEvents() {
    els.btnOptimize.addEventListener("click", runOptimization);

    els.btnResetPreset.addEventListener("click", () => {
      state = cloneDefaults();
      ensureNodePositions(true);
      runOptimization();
    });

    els.btnResetLayout.addEventListener("click", () => {
      ensureNodePositions(true);
      renderGraph();
    });

    els.btnAnimateRoute.addEventListener("click", animateCourier);

    const syncCapacity = (val) => {
      const parsed = Math.max(0, Math.min(5000, parseInt(val, 10) || 0));
      state.capacity = parsed;
      els.capacityInput.value = parsed;
      els.capacityRange.value = Math.min(50, Math.max(1, parsed));
      runOptimization();
    };
    els.capacityInput.addEventListener("change", (e) => syncCapacity(e.target.value));
    els.capacityRange.addEventListener("input", (e) => syncCapacity(e.target.value));

    els.depotSelect.addEventListener("change", (e) => {
      state.depot = e.target.value;
      runOptimization();
    });

    els.sortButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.sortCriteria = btn.dataset.sort;
        runOptimization();
      });
    });

    els.parcelForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const id = els.parcelId.value.trim();
      const weight = parseInt(els.parcelWeight.value, 10);
      const value = parseInt(els.parcelValue.value, 10);
      const deadline = parseInt(els.parcelDeadline.value, 10);
      const destination = els.parcelDest.value.trim();

      if (!id || !destination || Number.isNaN(weight) || weight < 1 || Number.isNaN(value)) {
        showAlert("Enter a valid parcel ID, weight (>= 1), value, deadline, and destination.", true);
        return;
      }
      if (state.parcels.some((p) => p.id.toLowerCase() === id.toLowerCase())) {
        showAlert(`Parcel ID "${id}" already exists. Choose a unique ID.`, true);
        return;
      }

      state.parcels.push({
        id,
        weight,
        value,
        deadline: Number.isNaN(deadline) ? 1 : Math.max(1, deadline),
        destination,
      });
      els.parcelForm.reset();
      runOptimization();
    });

    els.parcelsBody.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-del-parcel]");
      if (!btn) return;
      const targetId = btn.getAttribute("data-del-parcel");
      state.parcels = state.parcels.filter((p) => p.id !== targetId);
      runOptimization();
    });

    els.edgeForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const u = els.edgeU.value.trim();
      const v = els.edgeV.value.trim();
      const weight = parseFloat(els.edgeWeight.value);

      if (!u || !v || u === v || Number.isNaN(weight) || weight <= 0) {
        showAlert("Provide two distinct road nodes and a positive distance (km).", true);
        return;
      }

      const existing = state.edges.find(
        (ed) => (ed.u === u && ed.v === v) || (ed.u === v && ed.v === u)
      );
      if (existing) {
        existing.weight = weight;
      } else {
        state.edges.push({ u, v, weight });
      }
      els.edgeForm.reset();
      ensureNodePositions(false);
      runOptimization();
    });

    els.edgesBody.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-del-edge]");
      if (!btn) return;
      const idx = parseInt(btn.getAttribute("data-del-edge"), 10);
      if (!Number.isNaN(idx)) {
        state.edges.splice(idx, 1);
        runOptimization();
      }
    });

    els.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetId = btn.dataset.tab;
        els.tabButtons.forEach((b) => {
          const active = b === btn;
          b.classList.toggle("active", active);
          b.setAttribute("aria-selected", String(active));
        });
        els.tabPanes.forEach((pane) => {
          pane.classList.toggle("active", pane.id === targetId);
        });
      });
    });
  }

  async function init() {
    ensureNodePositions(true);
    bindEvents();
    await detectBackend();
    await runOptimization();
  }

  init();
})();

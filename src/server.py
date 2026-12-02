import heapq
import json
import math
import os
import sys
import time
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

SRC_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.dirname(SRC_DIR)
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

from graph import DeliveryGraph
from knapsack import solve_knapsack
from sorting import sort_parcels
from tsp import nearest_neighbor_tsp


DEFAULT_DATA = {
    "capacity": 15,
    "depot": "Depot",
    "sortCriteria": "value",
    "parcels": [
        {"id": "P1", "weight": 5, "value": 50, "deadline": 2, "destination": "A"},
        {"id": "P2", "weight": 4, "value": 40, "deadline": 1, "destination": "C"},
        {"id": "P3", "weight": 6, "value": 60, "deadline": 3, "destination": "D"},
        {"id": "P4", "weight": 3, "value": 30, "deadline": 4, "destination": "B"},
        {"id": "P5", "weight": 7, "value": 80, "deadline": 1, "destination": "E"},
    ],
    "edges": [
        {"u": "Depot", "v": "A", "weight": 4},
        {"u": "Depot", "v": "B", "weight": 2},
        {"u": "A", "v": "C", "weight": 5},
        {"u": "B", "v": "C", "weight": 8},
        {"u": "B", "v": "D", "weight": 10},
        {"u": "C", "v": "E", "weight": 2},
        {"u": "D", "v": "E", "weight": 3},
    ],
}


def shortest_path_between(graph_adj, start, end):
    """Reconstruct shortest path and distance between two nodes using Dijkstra."""
    if start == end:
        return [start], 0
    distances = {node: float("inf") for node in graph_adj}
    parents = {}
    distances[start] = 0
    pq = [(0, start)]

    while pq:
        dist, node = heapq.heappop(pq)
        if dist > distances.get(node, float("inf")):
            continue
        if node == end:
            break
        for neighbor, weight in graph_adj.get(node, []):
            cand = dist + weight
            if cand < distances.get(neighbor, float("inf")):
                distances[neighbor] = cand
                parents[neighbor] = node
                heapq.heappush(pq, (cand, neighbor))

    total = distances.get(end, float("inf"))
    if math.isinf(total):
        return [], None

    path = []
    cur = end
    while cur is not None:
        path.append(cur)
        if cur == start:
            break
        cur = parents.get(cur)
    path.reverse()
    return path, total


def build_knapsack_trace(parcels, capacity):
    """Build the 0/1 Knapsack DP matrix and trace matching knapsack.py."""
    sorted_parcels = sorted(parcels, key=lambda x: x["value"], reverse=True)
    n = len(sorted_parcels)
    dp = [[0 for _ in range(capacity + 1)] for _ in range(n + 1)]
    for i in range(1, n + 1):
        p = sorted_parcels[i - 1]
        for w in range(1, capacity + 1):
            if p["weight"] <= w:
                dp[i][w] = max(p["value"] + dp[i - 1][w - p["weight"]], dp[i - 1][w])
            else:
                dp[i][w] = dp[i - 1][w]

    w = capacity
    trace_cells = [[n, w]]
    chosen_rows = []
    for i in range(n, 0, -1):
        if dp[i][w] != dp[i - 1][w]:
            chosen_rows.append(i)
            w -= sorted_parcels[i - 1]["weight"]
        trace_cells.append([i - 1, w])

    return {
        "orderedIds": [p["id"] for p in sorted_parcels],
        "dp": dp,
        "traceCells": trace_cells,
        "chosenRows": chosen_rows,
    }


def run_optimization(payload):
    """Validate request payload and run all courier optimization phases."""
    capacity = int(payload.get("capacity", 15))
    if capacity < 0 or capacity > 5000:
        raise ValueError("Capacity must be between 0 and 5000 kg.")

    depot = str(payload.get("depot", "Depot")).strip()
    if not depot:
        raise ValueError("Depot node cannot be empty.")

    sort_criteria = str(payload.get("sortCriteria", "value")).strip().lower()
    if sort_criteria not in {"value", "deadline", "urgency"}:
        sort_criteria = "value"

    raw_parcels = payload.get("parcels", [])
    parcels = []
    for idx, item in enumerate(raw_parcels):
        p_id = str(item.get("id", f"P{idx + 1}")).strip()
        weight = int(item.get("weight", 1))
        value = int(item.get("value", 0))
        deadline = int(item.get("deadline", 1))
        destination = str(item.get("destination", "")).strip()
        if not p_id or not destination:
            raise ValueError(f"Parcel #{idx + 1} requires both an ID and destination.")
        if weight < 1:
            raise ValueError(f"Parcel {p_id} weight must be at least 1 kg.")
        parcels.append(
            {
                "id": p_id,
                "weight": weight,
                "value": value,
                "deadline": max(1, deadline),
                "destination": destination,
            }
        )

    raw_edges = payload.get("edges", [])
    graph = DeliveryGraph()
    graph.graph[depot] = []
    for idx, edge in enumerate(raw_edges):
        u = str(edge.get("u", "")).strip()
        v = str(edge.get("v", "")).strip()
        weight = float(edge.get("weight", 0))
        if not u or not v or u == v:
            raise ValueError(f"Road #{idx + 1} requires two distinct endpoints.")
        if weight <= 0:
            raise ValueError(f"Road {u}-{v} distance must be greater than 0.")
        weight_val = int(weight) if weight.is_integer() else round(weight, 2)
        graph.add_edge(u, v, weight_val)

    start_time = time.perf_counter()

    sorted_parcels = sort_parcels(parcels, criteria=sort_criteria)
    selected_parcels, total_value = solve_knapsack(parcels, capacity)
    selected_ids = {p["id"] for p in selected_parcels}

    destinations = sorted({p["destination"] for p in selected_parcels})
    reachable_destinations = []
    unreachable_destinations = []
    depot_distances = graph.dijkstra(depot)
    for dest in destinations:
        if dest in graph.graph and not math.isinf(depot_distances.get(dest, float("inf"))):
            reachable_destinations.append(dest)
        else:
            unreachable_destinations.append(dest)

    tour, tour_distance = nearest_neighbor_tsp(graph, depot, reachable_destinations)
    if math.isinf(tour_distance):
        tour_distance = None

    end_time = time.perf_counter()
    exec_ms = (end_time - start_time) * 1000

    # Expand each TSP leg into actual road-graph shortest path segments
    segments = []
    expanded_path = [tour[0]] if tour else []
    for i in range(len(tour) - 1):
        frm = tour[i]
        to = tour[i + 1]
        sub_path, dist = shortest_path_between(graph.graph, frm, to)
        segments.append({"from": frm, "to": to, "path": sub_path, "distance": dist})
        if len(sub_path) > 1:
            expanded_path.extend(sub_path[1:])

    dp_trace = build_knapsack_trace(parcels, capacity) if capacity <= 60 and len(parcels) <= 30 else None

    return {
        "engine": "python",
        "capacity": capacity,
        "depot": depot,
        "sortCriteria": sort_criteria,
        "sortedParcels": sorted_parcels,
        "selectedParcels": selected_parcels,
        "selectedIds": list(selected_ids),
        "totalValue": total_value,
        "totalWeight": sum(p["weight"] for p in selected_parcels),
        "destinations": destinations,
        "unreachableDestinations": unreachable_destinations,
        "tour": tour,
        "tourDistance": tour_distance,
        "segments": segments,
        "expandedPath": expanded_path,
        "depotDistances": {
            k: (None if math.isinf(v) else v) for k, v in depot_distances.items()
        },
        "executionMs": round(exec_ms, 4),
        "dpTrace": dp_trace,
    }


class CourierRequestHandler(SimpleHTTPRequestHandler):
    """Serves static frontend assets and JSON API endpoints."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT_DIR, **kwargs)

    def _send_json(self, status, data):
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/health":
            self._send_json(HTTPStatus.OK, {"status": "ok", "engine": "python"})
            return
        if self.path == "/api/defaults":
            self._send_json(HTTPStatus.OK, DEFAULT_DATA)
            return
        if self.path == "/":
            self.path = "/index.html"
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/optimize":
            self._send_json(HTTPStatus.NOT_FOUND, {"error": "Endpoint not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))
            result = run_optimization(payload)
            self._send_json(HTTPStatus.OK, result)
        except ValueError as exc:
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
        except Exception as exc:
            self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})

    def log_message(self, format, *args):
        # Keep console output clean
        return


def main():
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer(("127.0.0.1", port), CourierRequestHandler)
    print(f"Mini Courier System UI & API running at http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server.")
        server.server_close()


if __name__ == "__main__":
    main()

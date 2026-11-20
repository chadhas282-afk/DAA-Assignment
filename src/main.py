import time
from knapsack import solve_knapsack
from graph import DeliveryGraph
from tsp import nearest_neighbor_tsp

def main():
    capacity = 15
    parcels = [
        {"id": "P1", "weight": 5, "value": 50, "deadline": 2, "destination": "A"},
        {"id": "P2", "weight": 4, "value": 40, "deadline": 1, "destination": "C"},
        {"id": "P3", "weight": 6, "value": 60, "deadline": 3, "destination": "D"},
        {"id": "P4", "weight": 3, "value": 30, "deadline": 4, "destination": "B"},
        {"id": "P5", "weight": 7, "value": 80, "deadline": 1, "destination": "E"}
    ]
    g = DeliveryGraph()
    g.add_edge("Depot", "A", 4)
    g.add_edge("Depot", "B", 2)
    g.add_edge("A", "C", 5)
    g.add_edge("B", "C", 8)
    g.add_edge("B", "D", 10)
    g.add_edge("C", "E", 2)
    g.add_edge("D", "E", 3)
    start_time = time.time()
    selected_parcels, total_value = solve_knapsack(parcels, capacity)
    print(f"\n[Phase 2] Vehicle Capacity: {capacity} kg")
    print(f"Optimal Selected Parcels (Total Value: {total_value}):")
    for p in selected_parcels:
        print(f"  - Parcel {p['id']}: Weight={p['weight']}kg, Value={p['value']}, Dest={p['destination']}")
    destinations = list(set(p['destination'] for p in selected_parcels))
    tour, tour_distance = nearest_neighbor_tsp(g, "Depot", destinations)
    print(f"\n[Phase 3] Graph & Route Optimization:")
    print(f"  - Delivery Destinations: {destinations}")
    print(f"  - Optimal Delivery Route: {' -> '.join(tour)}")
    print(f"  - Total Route Distance: {tour_distance} km")
    end_time = time.time()
    print(f"\n[Phase 4] Execution Time: {(end_time - start_time)*1000:.4f} ms")
if __name__ == "__main__":
    main()

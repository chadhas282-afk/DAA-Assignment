from graph import DeliveryGraph

def nearest_neighbor_tsp(graph_obj, start_node, delivery_nodes):
    unvisited = set(delivery_nodes)
    if start_node in unvisited:
        unvisited.remove(start_node)
    current_node = start_node
    tour = [start_node]
    total_distance = 0
    while unvisited:
        distances = graph_obj.dijkstra(current_node)
        next_node = min(unvisited, key=lambda node: distances.get(node, float('inf')))
        if distances[next_node] == float('inf'):
            break
        total_distance += distances[next_node]
        tour.append(next_node)
        unvisited.remove(next_node)
        current_node = next_node
    return_distances = graph_obj.dijkstra(current_node)
    total_distance += return_distances.get(start_node, 0)
    tour.append(start_node)
    return tour, total_distance
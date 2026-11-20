def solve_knapsack(parcels, capacity):
    sorted_parcels = sorted(parcels, key=lambda x: x['value'], reverse=True)
    n = len(sorted_parcels)
    dp = [[0 for _ in range(capacity + 1)] for _ in range(n + 1)]
    for i in range(1, n + 1):
        p = sorted_parcels[i-1]
        for w in range(1, capacity + 1):
            if p['weight'] <= w:
                dp[i][w] = max(p['value'] + dp[i-1][w - p['weight']], dp[i-1][w])
            else:
                dp[i][w] = dp[i-1][w]
    w = capacity
    selected = []
    for i in range(n, 0, -1):
        if dp[i][w] != dp[i-1][w]:
            selected.append(sorted_parcels[i-1])
            w -= sorted_parcels[i-1]['weight']
    selected.reverse()
    return selected, dp[n][capacity]
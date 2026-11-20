def sort_parcels(parcels, criteria="value"):
    if criteria == "value":
        return sorted(parcels, key=lambda x: x['value'], reverse=True)
    elif criteria == "deadline":
        return sorted(parcels, key=lambda x: x['deadline'])
    elif criteria == "urgency":
        return sorted(parcels, key=lambda x: (x['value'] / max(1, x['weight'])), reverse=True)
    return parcels

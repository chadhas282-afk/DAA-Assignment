class Parcel:
    def __init__(self, p_id, weight, value, deadline, destination):
        self.id = p_id
        self.weight = weight
        self.value = value
        self.deadline = deadline
        self.destination = destination

    def to_dict(self):
        return {
            "id": self.id,
            "weight": self.weight,
            "value": self.value,
            "deadline": self.deadline,
            "destination": self.destination
        }

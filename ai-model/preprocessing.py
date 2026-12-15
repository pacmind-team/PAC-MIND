
import numpy as np

DIRECTIONS = ["up", "down", "left", "right"]

DIRECTION_TO_INDEX = {
    direction: index
    for index, direction in enumerate(DIRECTIONS)
}

INPUT_SIZE = 20


def one_hot(direction):
    vector = np.zeros(4, dtype=np.float32)

    if direction is None or direction == "":
        return vector

    if direction not in DIRECTION_TO_INDEX:
        raise ValueError(f"Invalid direction: {direction}")

    vector[DIRECTION_TO_INDEX[direction]] = 1.0

    return vector


def preprocess_input(
    current_direction,
    recent_directions,
    legal_directions
):
    if current_direction not in DIRECTIONS:
        raise ValueError("Invalid current direction")

    if len(recent_directions) > 3:
        raise ValueError("Maximum history length is 3")

    if not legal_directions:
        raise ValueError("Legal directions cannot be empty")

    for direction in legal_directions:
        if direction not in DIRECTIONS:
            raise ValueError(f"Invalid legal direction: {direction}")

    history = (
        [""] * (3 - len(recent_directions))
        + list(recent_directions)
    )

    features = []

    # Current direction: 4 features
    features.extend(one_hot(current_direction))

    # Movement history: 12 features
    for direction in history:
        features.extend(one_hot(direction))

    # Legal directions: 4 features
    legal_mask = [
        float(direction in legal_directions)
        for direction in DIRECTIONS
    ]

    features.extend(legal_mask)

    result = np.array(features, dtype=np.float32)

    assert result.shape == (INPUT_SIZE,)

    return result


def encode_target(direction):
    return DIRECTION_TO_INDEX[direction]


def decode_prediction(index):
    return DIRECTIONS[int(index)]


if __name__ == "__main__":

    features = preprocess_input(
        current_direction="right",
        recent_directions=["up", "right", "left"],
        legal_directions=["up", "left", "right"]
    )

    print("=" * 50)
    print("PAC-MIND PREPROCESSING TEST")
    print("=" * 50)

    print("Direction order:", DIRECTIONS)
    print("Input features:", features)
    print("Input shape:", features.shape)
    print("Data type:", features.dtype)
    print("Total features:", len(features))

    empty_history = preprocess_input(
        "right", [], ["up", "right"]
    )

    assert np.all(empty_history[4:16] == 0)

    print("\nEmpty history test: PASSED")
    print("Preprocessing completed successfully!")

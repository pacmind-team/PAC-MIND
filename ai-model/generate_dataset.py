
import csv
import random
from pathlib import Path
from collections import Counter


# ==========================================
# CONFIGURATION
# ==========================================

SEED = 123

PLAYERS_PER_BEHAVIOUR = 100
SAMPLES_PER_PLAYER = 40

random.seed(SEED)

DIRECTIONS = [
    "up",
    "down",
    "left",
    "right"
]

BEHAVIOURS = [
    "straight",
    "left_turn",
    "right_turn",
    "alternating",
    "random"
]

BASE_DIR = Path(__file__).resolve().parent

DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(exist_ok=True)

OUTPUT_PATH = DATA_DIR / "player_movements.csv"


# ==========================================
# DIRECTION MAPPING
# ==========================================

LEFT_TURN = {
    "up": "left",
    "left": "down",
    "down": "right",
    "right": "up"
}

RIGHT_TURN = {
    "up": "right",
    "right": "down",
    "down": "left",
    "left": "up"
}

OPPOSITE = {
    "up": "down",
    "down": "up",
    "left": "right",
    "right": "left"
}


# ==========================================
# GENERATE LEGAL DIRECTIONS
# ==========================================

def generate_legal_directions(current):

    possible = [
        direction
        for direction in DIRECTIONS
        if direction != OPPOSITE[current]
    ]

    # Occasionally allow reverse movement
    if random.random() < 0.10:
        possible = DIRECTIONS.copy()

    # Simulate junctions with 2 or 3 choices
    number_of_choices = random.choice([2, 3])

    legal = random.sample(
        possible,
        number_of_choices
    )

    return [
        direction
        for direction in DIRECTIONS
        if direction in legal
    ]


# ==========================================
# SIMULATE PLAYER BEHAVIOUR
# ==========================================

def choose_next_direction(
    behaviour,
    current,
    legal,
    step
):

    if behaviour == "straight":

        preferred = current

    elif behaviour == "left_turn":

        preferred = LEFT_TURN[current]

    elif behaviour == "right_turn":

        preferred = RIGHT_TURN[current]

    elif behaviour == "alternating":

        if step % 2 == 0:
            preferred = LEFT_TURN[current]
        else:
            preferred = RIGHT_TURN[current]

    else:

        return random.choice(legal)

    # Follow preferred behaviour 85% of the time
    # when the preferred direction is legal

    if preferred in legal and random.random() < 0.85:

        return preferred

    return random.choice(legal)


# ==========================================
# GENERATE ONE PLAYER SESSION
# ==========================================

def generate_player_session(
    player_id,
    behaviour,
    split
):

    rows = []

    current = random.choice(DIRECTIONS)

    history = []

    for step in range(SAMPLES_PER_PLAYER):

        legal = generate_legal_directions(
            current
        )

        target = choose_next_direction(
            behaviour,
            current,
            legal,
            step
        )

        # Pad history to exactly 3 directions
        padded_history = (
            [""] * (3 - len(history))
            + history
        )

        row = {
            "player_id": player_id,

            "behaviour": behaviour,

            "split": split,

            "current_direction": current,

            "history_1": padded_history[0],

            "history_2": padded_history[1],

            "history_3": padded_history[2],

            "legal_up": int("up" in legal),

            "legal_down": int("down" in legal),

            "legal_left": int("left" in legal),

            "legal_right": int("right" in legal),

            "target": target
        }

        # Ensure the target direction is legal
        assert target in legal

        rows.append(row)

        # Update movement history
        history.append(current)

        history = history[-3:]

        # Move player to next direction
        current = target

    return rows


# ==========================================
# GENERATE COMPLETE DATASET
# ==========================================

def generate_dataset():

    print("=" * 65)
    print("PAC-MIND EXPANDED DATASET GENERATION")
    print("=" * 65)

    all_rows = []

    player_number = 0

    for behaviour in BEHAVIOURS:

        player_indices = list(
            range(PLAYERS_PER_BEHAVIOUR)
        )

        random.shuffle(player_indices)

        # Split by player, not individual movement
        train_count = int(
            PLAYERS_PER_BEHAVIOUR * 0.70
        )

        val_count = int(
            PLAYERS_PER_BEHAVIOUR * 0.15
        )

        train_players = set(
            player_indices[:train_count]
        )

        val_players = set(
            player_indices[
                train_count:
                train_count + val_count
            ]
        )

        test_players = set(
            player_indices[
                train_count + val_count:
            ]
        )

        # Verify no overlap between splits
        assert train_players.isdisjoint(
            val_players
        )

        assert train_players.isdisjoint(
            test_players
        )

        assert val_players.isdisjoint(
            test_players
        )

        for index in range(
            PLAYERS_PER_BEHAVIOUR
        ):

            player_number += 1

            player_id = f"player_{player_number:04d}"

            if index in train_players:

                split = "train"

            elif index in val_players:

                split = "validation"

            else:

                split = "test"

            player_rows = generate_player_session(
                player_id,
                behaviour,
                split
            )

            all_rows.extend(player_rows)

        print(
            f"Generated {behaviour}: "
            f"{PLAYERS_PER_BEHAVIOUR} players"
        )

    # Shuffle rows
    random.shuffle(all_rows)

    fieldnames = [
        "player_id",
        "behaviour",
        "split",
        "current_direction",
        "history_1",
        "history_2",
        "history_3",
        "legal_up",
        "legal_down",
        "legal_left",
        "legal_right",
        "target"
    ]

    # Save dataset
    with open(
        OUTPUT_PATH,
        "w",
        newline="",
        encoding="utf-8"
    ) as file:

        writer = csv.DictWriter(
            file,
            fieldnames=fieldnames
        )

        writer.writeheader()

        writer.writerows(all_rows)

    # ======================================
    # DATASET STATISTICS
    # ======================================

    split_counts = Counter(
        row["split"]
        for row in all_rows
    )

    behaviour_counts = Counter(
        row["behaviour"]
        for row in all_rows
    )

    target_counts = Counter(
        row["target"]
        for row in all_rows
    )

    unique_players = set(
        row["player_id"]
        for row in all_rows
    )

    print("\n" + "=" * 65)
    print("DATASET GENERATION COMPLETED")
    print("=" * 65)

    print("Random seed:", SEED)

    print("Total samples:", len(all_rows))

    print("Total players:", len(unique_players))

    print(
        "Samples per player:",
        SAMPLES_PER_PLAYER
    )

    print("\nDataset splits:")

    for split in [
        "train",
        "validation",
        "test"
    ]:

        print(
            f"{split}: {split_counts[split]}"
        )

    print("\nBehaviour distribution:")

    for behaviour in BEHAVIOURS:

        print(
            f"{behaviour}: "
            f"{behaviour_counts[behaviour]}"
        )

    print("\nTarget direction distribution:")

    for direction in DIRECTIONS:

        print(
            f"{direction}: "
            f"{target_counts[direction]}"
        )

    # ======================================
    # DATASET VALIDATION
    # ======================================

    player_splits = {}

    for row in all_rows:

        player_id = row["player_id"]

        split = row["split"]

        if player_id in player_splits:

            assert player_splits[player_id] == split

        else:

            player_splits[player_id] = split

        assert row[
            f"legal_{row['target']}"
        ] == 1

    expected_samples = (
        len(BEHAVIOURS)
        * PLAYERS_PER_BEHAVIOUR
        * SAMPLES_PER_PLAYER
    )

    assert len(all_rows) == expected_samples

    print("\nDataset validation:")

    print("Sample count: PASSED")

    print("Player split isolation: PASSED")

    print("All target directions legal: PASSED")

    print("\nDataset saved to:", OUTPUT_PATH)

    print(
        "Dataset size:",
        round(
            OUTPUT_PATH.stat().st_size / 1024 / 1024,
            2
        ),
        "MB"
    )

    print("\nDataset ready for model training!")


if __name__ == "__main__":

    generate_dataset()


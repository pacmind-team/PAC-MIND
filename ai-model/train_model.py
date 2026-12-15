
import csv
import random
import json
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn

from torch.utils.data import DataLoader, TensorDataset

from preprocessing import (
    DIRECTIONS,
    preprocess_input,
    encode_target
)


# ==========================================
# CONFIGURATION
# ==========================================

SEED = 42
EPOCHS = 100
BATCH_SIZE = 32
LEARNING_RATE = 0.001

random.seed(SEED)
np.random.seed(SEED)
torch.manual_seed(SEED)
torch.set_num_threads(2)

BASE_DIR = Path(__file__).resolve().parent

DATA_PATH = BASE_DIR / "data" / "player_movements.csv"

MODEL_DIR = BASE_DIR / "models"
MODEL_DIR.mkdir(exist_ok=True)

MODEL_PATH = MODEL_DIR / "pacmind_model.pth"


# ==========================================
# IMPROVED NEURAL NETWORK
# ==========================================

class PacMindModel(nn.Module):

    def __init__(self):
        super().__init__()

        self.network = nn.Sequential(

            nn.Linear(20, 64),
            nn.ReLU(),
            nn.Dropout(0.1),

            nn.Linear(64, 32),
            nn.ReLU(),
            nn.Dropout(0.1),

            nn.Linear(32, 16),
            nn.ReLU(),

            nn.Linear(16, 4)
        )

    def forward(self, x):
        return self.network(x)


# ==========================================
# MASK ILLEGAL DIRECTIONS
# ==========================================

def mask_illegal(logits, features):

    legal_mask = features[:, 16:20] > 0

    return logits.masked_fill(
        ~legal_mask,
        -1e9
    )


# ==========================================
# LOAD DATASET
# ==========================================

def load_dataset():

    splits = {
        "train": {"x": [], "y": []},
        "validation": {"x": [], "y": []},
        "test": {"x": [], "y": []}
    }

    with open(
        DATA_PATH,
        "r",
        encoding="utf-8"
    ) as file:

        reader = csv.DictReader(file)

        for row in reader:

            current = row["current_direction"]

            history = [
                row["history_1"],
                row["history_2"],
                row["history_3"]
            ]

            legal = [
                direction
                for direction in DIRECTIONS
                if int(row[f"legal_{direction}"]) == 1
            ]

            features = preprocess_input(
                current,
                history,
                legal
            )

            target = encode_target(row["target"])

            split = row["split"]

            splits[split]["x"].append(features)
            splits[split]["y"].append(target)

    datasets = {}

    for name, values in splits.items():

        x = torch.tensor(
            np.array(values["x"]),
            dtype=torch.float32
        )

        y = torch.tensor(
            values["y"],
            dtype=torch.long
        )

        datasets[name] = TensorDataset(x, y)

    return datasets


# ==========================================
# MODEL EVALUATION
# ==========================================

def evaluate(model, loader, criterion):

    model.eval()

    total_loss = 0
    correct = 0
    total = 0

    with torch.no_grad():

        for x, y in loader:

            logits = model(x)

            logits = mask_illegal(logits, x)

            loss = criterion(logits, y)

            predictions = logits.argmax(dim=1)

            total_loss += loss.item() * len(y)

            correct += (
                predictions == y
            ).sum().item()

            total += len(y)

    return total_loss / total, correct / total


# ==========================================
# BASELINE ACCURACY
# ==========================================

def baseline_accuracy(dataset):

    correct = 0

    for x, y in dataset:

        current = int(x[:4].argmax().item())

        legal = [
            i for i in range(4)
            if x[16 + i].item() == 1
        ]

        if current in legal:
            prediction = current
        else:
            prediction = legal[0]

        if prediction == y.item():
            correct += 1

    return correct / len(dataset)


# ==========================================
# TRAINING
# ==========================================

def train():

    print("=" * 65)
    print("PAC-MIND IMPROVED NEURAL NETWORK TRAINING")
    print("=" * 65)

    datasets = load_dataset()

    for name, dataset in datasets.items():
        print(f"{name}: {len(dataset)} samples")

    train_loader = DataLoader(
        datasets["train"],
        batch_size=BATCH_SIZE,
        shuffle=True,
        generator=torch.Generator().manual_seed(SEED)
    )

    val_loader = DataLoader(
        datasets["validation"],
        batch_size=BATCH_SIZE
    )

    test_loader = DataLoader(
        datasets["test"],
        batch_size=BATCH_SIZE
    )

    model = PacMindModel()

    criterion = nn.CrossEntropyLoss()

    # Improved optimizer
    optimizer = torch.optim.AdamW(
        model.parameters(),
        lr=LEARNING_RATE,
        weight_decay=0.0001
    )

    # Adaptive learning rate
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer,
        mode="min",
        factor=0.5,
        patience=8,
        min_lr=0.00001
    )

    parameters = sum(
        p.numel()
        for p in model.parameters()
        if p.requires_grad
    )

    print("\nModel architecture:")
    print(model)

    print("\nTrainable parameters:", parameters)
    print("Training device: CPU")
    print("Optimizer: AdamW")
    print("Dropout: 10%")
    print("Epochs:", EPOCHS)
    print("Batch size:", BATCH_SIZE)

    print("\nTraining started...\n")

    best_val_loss = float("inf")
    best_epoch = 0

    training_history = []

    for epoch in range(1, EPOCHS + 1):

        model.train()

        total_loss = 0
        correct = 0
        total = 0

        for x, y in train_loader:

            optimizer.zero_grad()

            logits = model(x)

            logits = mask_illegal(logits, x)

            loss = criterion(logits, y)

            loss.backward()

            optimizer.step()

            total_loss += loss.item() * len(y)

            predictions = logits.argmax(dim=1)

            correct += (
                predictions == y
            ).sum().item()

            total += len(y)

        train_loss = total_loss / total
        train_acc = correct / total

        val_loss, val_acc = evaluate(
            model,
            val_loader,
            criterion
        )

        # Automatically adjust learning rate
        scheduler.step(val_loss)

        current_lr = optimizer.param_groups[0]["lr"]

        training_history.append({
            "epoch": epoch,
            "train_loss": train_loss,
            "train_accuracy": train_acc,
            "validation_loss": val_loss,
            "validation_accuracy": val_acc,
            "learning_rate": current_lr
        })

        # Save best validation model
        if val_loss < best_val_loss:

            best_val_loss = val_loss
            best_epoch = epoch

            torch.save(
                model.state_dict(),
                MODEL_PATH
            )

        if epoch == 1 or epoch % 5 == 0:

            print(
                f"Epoch {epoch:03d}/{EPOCHS} | "
                f"Train Loss: {train_loss:.4f} | "
                f"Train Acc: {train_acc * 100:.2f}% | "
                f"Val Loss: {val_loss:.4f} | "
                f"Val Acc: {val_acc * 100:.2f}% | "
                f"LR: {current_lr:.6f}"
            )

    # ======================================
    # LOAD BEST MODEL
    # ======================================

    model.load_state_dict(
        torch.load(
            MODEL_PATH,
            map_location="cpu",
            weights_only=True
        )
    )

    model.eval()

    test_loss, test_acc = evaluate(
        model,
        test_loader,
        criterion
    )

    best_val_loss, best_val_acc = evaluate(
        model,
        val_loader,
        criterion
    )

    baseline_acc = baseline_accuracy(
        datasets["test"]
    )

    improvement = (
        test_acc - baseline_acc
    ) * 100

    # ======================================
    # SAVE TRAINING RESULTS
    # ======================================

    results = {
        "model_version": "v2",
        "dataset_type": "synthetic",
        "architecture": [20, 64, 32, 16, 4],
        "optimizer": "AdamW",
        "dropout": 0.1,
        "training_samples": len(datasets["train"]),
        "validation_samples": len(datasets["validation"]),
        "test_samples": len(datasets["test"]),
        "parameters": parameters,
        "epochs": EPOCHS,
        "best_epoch": best_epoch,
        "best_validation_loss": best_val_loss,
        "best_validation_accuracy_percent": best_val_acc * 100,
        "test_loss": test_loss,
        "test_accuracy_percent": test_acc * 100,
        "baseline_accuracy_percent": baseline_acc * 100,
        "improvement_percentage_points": improvement,
        "training_history": training_history
    }

    results_path = MODEL_DIR / "training_results.json"

    with open(
        results_path,
        "w",
        encoding="utf-8"
    ) as file:

        json.dump(results, file, indent=4)

    # ======================================
    # FINAL RESULTS
    # ======================================

    print("\n" + "=" * 65)
    print("IMPROVED MODEL TRAINING COMPLETED")
    print("=" * 65)

    print(f"Best epoch: {best_epoch}")

    print(
        f"Validation accuracy: "
        f"{best_val_acc * 100:.2f}%"
    )

    print(f"Test accuracy: {test_acc * 100:.2f}%")

    print(f"Baseline accuracy: {baseline_acc * 100:.2f}%")

    print(
        f"Improvement over baseline: "
        f"{improvement:.2f} percentage points"
    )

    print(f"Test loss: {test_loss:.4f}")

    if test_acc >= 0.60:
        print("\n60% ACCURACY TARGET ACHIEVED!")
    else:
        print("\n60% accuracy target not yet achieved.")

    print("\nModel saved to:", MODEL_PATH)

    print("Results saved to:", results_path)

    print("\nNote: Results are based on synthetic test data.")
    print("A fresh test set is needed for final independent evaluation.")


if __name__ == "__main__":
    train()

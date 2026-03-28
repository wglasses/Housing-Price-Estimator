#!/usr/bin/env python3

from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder

# Paths
SCRIPT_DIR = Path(__file__).resolve().parent
DATA_PATH = SCRIPT_DIR / "redfin_monthly_data.csv"
MODEL_PATH = SCRIPT_DIR / "random_forest_classifier.pkl"


def load_and_preprocess_data():
    """Load Redfin data and prepare features for classification."""
    df = pd.read_csv(DATA_PATH)
    df.columns = [col.strip().lower() for col in df.columns]

    required_cols = [
        "period_begin",
        "city",
        "state_code",
        "median_sale_price",
        "median_list_price",
        "homes_sold",
        "new_listings",
    ]
    df = df[required_cols].copy()

    df["period_begin"] = pd.to_datetime(df["period_begin"], errors="coerce")
    numeric_cols = ["median_sale_price", "median_list_price", "homes_sold", "new_listings"]
    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.dropna()

    # Derive calendar features from period_begin.
    df["year"] = df["period_begin"].dt.year
    df["month"] = df["period_begin"].dt.month

    # Binary label: 1 if sale price is above/equal overall median, else 0.
    price_threshold = float(df["median_sale_price"].median())
    df["high_price"] = (df["median_sale_price"] >= price_threshold).astype(int)

    feature_cols = ["year", "month", "city", "state_code", "median_list_price", "homes_sold", "new_listings"]
    X = df[feature_cols]
    y = df["high_price"]

    return X, y, price_threshold


def build_pipeline():
    """Build preprocessing + Random Forest classification pipeline."""
    categorical_features = ["city", "state_code"]
    numeric_features = ["year", "month", "median_list_price", "homes_sold", "new_listings"]

    preprocess = ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore"), categorical_features),
            ("num", "passthrough", numeric_features),
        ]
    )

    model = RandomForestClassifier(
        n_estimators=300,
        random_state=42,
        class_weight="balanced",
        n_jobs=-1,
    )

    return Pipeline([
        ("preprocess", preprocess),
        ("model", model),
    ])


def train_and_evaluate(X, y):
    """Train with train/test split, then evaluate with k-fold validation."""
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=0.2,
        random_state=42,
        stratify=y,
    )

    pipeline = build_pipeline()
    pipeline.fit(X_train, y_train)

    y_pred = pipeline.predict(X_test)
    test_accuracy = accuracy_score(y_test, y_pred)

    print("Train/Test Evaluation:")
    print(f"  Train rows: {len(X_train):,}")
    print(f"  Test rows: {len(X_test):,}")
    print(f"  Accuracy: {test_accuracy:.4f} ({test_accuracy * 100:.2f}%)")
    print("\nClassification report:")
    print(classification_report(y_test, y_pred, target_names=["Lower-Price", "Higher-Price"]))

    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cv_scores = cross_val_score(pipeline, X, y, cv=cv, scoring="accuracy", n_jobs=-1)

    print("5-Fold Cross-Validation (Accuracy):")
    print(f"  Fold scores: {np.array2string(cv_scores, precision=4)}")
    print(f"  Mean accuracy: {cv_scores.mean():.4f} ({cv_scores.mean() * 100:.2f}%)")
    print(f"  Std dev: {cv_scores.std():.4f}")

    return pipeline, test_accuracy, cv_scores


def save_model(pipeline, price_threshold):
    """Save trained classifier and metadata."""
    payload = {
        "pipeline": pipeline,
        "price_threshold": price_threshold,
        "target_definition": "high_price = median_sale_price >= overall_median",
    }
    joblib.dump(payload, MODEL_PATH)
    print(f"\nSaved classifier to: {MODEL_PATH}")


if __name__ == "__main__":
    X, y, threshold = load_and_preprocess_data()
    print("Random Forest Classifier: Home Price Tier Prediction")
    print(f"Rows used: {len(X):,}")
    print(f"High-price threshold: ${threshold:,.2f}\n")

    model_pipeline, _, _ = train_and_evaluate(X, y)
    save_model(model_pipeline, threshold)
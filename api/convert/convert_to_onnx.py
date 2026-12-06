"""
One-time conversion: Keras (.keras) -> ONNX (.onnx) for the Node.js API.

Run this on your PC (NOT on the EC2 free-tier box - TensorFlow is too heavy for 1 GB RAM).

    python -m venv .venv
    .venv\\Scripts\\activate            (Windows)   |   source .venv/bin/activate  (Linux/mac)
    pip install -r convert/requirements.txt
    python convert/convert_to_onnx.py                       # DenseNet121 only (default, lightest)
    python convert/convert_to_onnx.py --models all
    python convert/convert_to_onnx.py --models ResNet50 DenseNet121

Outputs go to api/models/:  <Model>.onnx, class_names.json, metrics.json
"""
import argparse
import csv
import json
import os
import shutil
import sys
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")

import numpy as np
import keras
import tensorflow as tf
import tf2onnx

HERE = Path(__file__).resolve().parent
API_DIR = HERE.parent
TRAINING_DIR = API_DIR.parent / "training"
KERAS_DIR = TRAINING_DIR / "keras_models"      # <Model>_best.keras
RESULTS_DIR = TRAINING_DIR / "results"         # <Model>/<Model>_balanced_test_classification_report.csv
SPLITS_DIR = TRAINING_DIR / "data_splits"      # class_names.json + split CSVs
OUT_DIR = API_DIR / "models"

ALL_MODELS = ["ResNet50", "DenseNet121", "Xception", "InceptionV3", "NASNetMobile", "VGG16"]


# --------------------------------------------------------------------------------------
# The training notebook used two custom preprocessing layers (registered package
# "SkinModels"). Their code is not stored inside the .keras file, so they are
# re-declared here. They have no weights; they reproduce the standard
# keras.applications preprocess_input() modes:
#   TorchImageNetPreprocess -> "torch" mode (DenseNet):   x/255, minus ImageNet mean, / std
#   BGRMeanPreprocess       -> "caffe" mode (ResNet/VGG): RGB->BGR, minus ImageNet BGR mean
# If your notebook defined them differently, edit call() below to match.
# --------------------------------------------------------------------------------------
@keras.saving.register_keras_serializable(package="SkinModels")
class TorchImageNetPreprocess(keras.layers.Layer):
    def call(self, x):
        mean = tf.constant([0.485, 0.456, 0.406], dtype=x.dtype)
        std = tf.constant([0.229, 0.224, 0.225], dtype=x.dtype)
        return (x / 255.0 - mean) / std


@keras.saving.register_keras_serializable(package="SkinModels")
class BGRMeanPreprocess(keras.layers.Layer):
    def call(self, x):
        x = x[..., ::-1]
        mean = tf.constant([103.939, 116.779, 123.68], dtype=x.dtype)
        return x - mean


def load_metrics(name):
    """Read the balanced-test classification report produced during training."""
    path = RESULTS_DIR / name / f"{name}_balanced_test_classification_report.csv"
    if not path.exists():
        return None
    with open(path, newline="", encoding="utf-8") as f:
        rows = {r[""]: r for r in csv.DictReader(f)}
    macro = rows.get("macro avg", {})
    return {
        "test_accuracy": float(rows["accuracy"]["precision"]) if "accuracy" in rows else None,
        "macro_precision": float(macro.get("precision", "nan")),
        "macro_recall": float(macro.get("recall", "nan")),
        "macro_f1": float(macro.get("f1-score", "nan")),
        "test_set": "balanced (80 images/class, 1280 total)",
    }


def convert(name):
    src = KERAS_DIR / f"{name}_best.keras"
    if not src.exists():
        print(f"  [skip] {src.name} not found")
        return False
    print(f"  loading {src.name} ...")
    model = keras.models.load_model(src, compile=False)

    # Run a forward pass with Keras so we can check the ONNX output matches.
    rng = np.random.default_rng(0)
    sample = rng.uniform(0, 255, size=(2, 224, 224, 3)).astype(np.float32)
    keras_out = model.predict(sample, verbose=0)

    spec = (tf.TensorSpec((None, 224, 224, 3), tf.float32, name="image"),)

    @tf.function(input_signature=spec)
    def serve(image):
        return {"probabilities": model(image, training=False)}

    out = OUT_DIR / f"{name}.onnx"
    print(f"  converting -> {out.name} ...")
    tf2onnx.convert.from_function(serve, input_signature=spec, opset=17, output_path=str(out))

    import onnxruntime as ort
    sess = ort.InferenceSession(str(out), providers=["CPUExecutionProvider"])
    onnx_out = sess.run(None, {sess.get_inputs()[0].name: sample})[0]
    diff = float(np.max(np.abs(onnx_out - keras_out)))
    print(f"  verified: max |keras - onnx| = {diff:.2e}  ({out.stat().st_size / 1e6:.1f} MB)")
    if diff > 1e-3:
        print("  WARNING: outputs differ more than expected")
    return True


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", nargs="*", default=["DenseNet121"], help="e.g. DenseNet121 ResNet50; use --models all for every model")
    args = ap.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy(SPLITS_DIR / "class_names.json", OUT_DIR / "class_names.json")

    metrics_path = OUT_DIR / "metrics.json"
    metrics = json.loads(metrics_path.read_text()) if metrics_path.exists() else {}

    names = ALL_MODELS if args.models == ["all"] else args.models
    for name in names:
        print(f"[{name}]")
        if convert(name):
            metrics[name] = load_metrics(name)
        keras.backend.clear_session()

    metrics_path.write_text(json.dumps(metrics, indent=2))
    print(f"done -> {OUT_DIR}")


if __name__ == "__main__":
    sys.exit(main())

"""Benchmark two vision backbones on GPU 0, extract embeddings, and export winning ONNX."""

from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path
from typing import Any

# Hardware rule: NEVER use or touch GPU 1 (RTX 3060)
os.environ["CUDA_VISIBLE_DEVICES"] = "0"

import numpy as np
import onnx
import onnxruntime as ort
import pandas as pd
import timm
import torch
import torch.nn as nn
import torch.nn.functional as F
from onnxruntime.quantization import QuantType, quantize_dynamic
from PIL import Image
from scipy.stats import spearmanr
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import roc_auc_score, root_mean_squared_error
from torch.utils.data import DataLoader, Dataset
from tqdm import tqdm

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))

from src.ml.image_features import preprocess_for_vision_onnx

RAW_ADOPTION = ROOT / "data" / "raw" / "petfinder-adoption-prediction"
RAW_PAWPULARITY = ROOT / "data" / "raw" / "petfinder-pawpularity-score"
PROCESSED_DIR = ROOT / "data" / "processed"
ARTIFACTS_DIR = ROOT / "artifacts"

CANDIDATES = [
    ("mobilenetv3", "mobilenetv3_large_100"),
    ("clip_vit_b32", "vit_base_patch32_clip_224.openai"),
]


class L2NormalizedBackbone(nn.Module):
    """Wrap a timm feature backbone to output unit-norm embeddings."""

    def __init__(self, backbone: nn.Module) -> None:
        super().__init__()
        self.backbone = backbone

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        feats = self.backbone(x)
        return F.normalize(feats, p=2, dim=-1)


class ImageListDataset(Dataset):
    """Dataset loading RGB images with a deterministic timm transform."""

    def __init__(self, paths: list[Path | None], transform: Any, img_size: int) -> None:
        self.paths = paths
        self.transform = transform
        self.fallback = Image.new("RGB", (img_size, img_size), (128, 128, 128))

    def __len__(self) -> int:
        return len(self.paths)

    def __getitem__(self, idx: int) -> tuple[torch.Tensor, int]:
        p = self.paths[idx]
        if p is None or not p.exists():
            return self.transform(self.fallback), 0
        try:
            with Image.open(p) as im:
                rgb = im.convert("RGB")
                return self.transform(rgb), 1
        except Exception:
            return self.transform(self.fallback), 0


def extract_embeddings(
    wrapper: nn.Module,
    paths: list[Path | None],
    transform: Any,
    img_size: int,
    emb_dim: int,
    device: torch.device,
) -> tuple[np.ndarray, np.ndarray]:
    """Extract L2-normalized float32 embeddings on GPU 0."""
    ds = ImageListDataset(paths, transform, img_size)
    loader = DataLoader(ds, batch_size=128, shuffle=False, num_workers=6, pin_memory=True)
    embs = np.zeros((len(paths), emb_dim), dtype=np.float32)
    has_img = np.zeros(len(paths), dtype=np.uint8)

    offset = 0
    wrapper.eval()
    with torch.no_grad():
        for xb, valid in tqdm(loader, desc="Extracting", leave=False):
            bs = xb.shape[0]
            xb = xb.to(device, non_blocking=True)
            with torch.amp.autocast("cuda", dtype=torch.float16):
                out = wrapper(xb)
            out_np = out.float().cpu().numpy()
            valid_np = valid.numpy().astype(np.uint8)
            # Zero out missing photos cleanly
            out_np[valid_np == 0] = 0.0
            embs[offset : offset + bs] = out_np
            has_img[offset : offset + bs] = valid_np
            offset += bs
    return embs, has_img


def benchmark_embeddings(
    emb_adopt: np.ndarray,
    has_img_adopt: np.ndarray,
    emb_paw: np.ndarray,
    adopt_df: pd.DataFrame,
    adopt_folds: np.ndarray,
    paw_df: pd.DataFrame,
    paw_folds: np.ndarray,
) -> dict[str, float]:
    """Evaluate 5-fold Pawpularity RMSE, Species Probe AUC, and Rescue Twin retrieval."""
    # 1. Pawpularity 5-fold Ridge
    y_paw = paw_df["Pawpularity"].to_numpy(dtype=float)
    oof_paw = np.zeros(len(paw_df), dtype=float)
    for f in range(5):
        tr = paw_folds != f
        va = paw_folds == f
        best_alpha = 50.0
        best_rmse = 1e9
        # Inner validation split on fold training set
        inner_val = (paw_folds == ((f + 1) % 5))
        inner_tr = tr & (~inner_val)
        for alpha in (1.0, 10.0, 50.0, 200.0):
            reg = Ridge(alpha=alpha)
            reg.fit(emb_paw[inner_tr], y_paw[inner_tr])
            r = float(root_mean_squared_error(y_paw[inner_val], reg.predict(emb_paw[inner_val])))
            if r < best_rmse:
                best_rmse = r
                best_alpha = alpha
        reg = Ridge(alpha=best_alpha)
        reg.fit(emb_paw[tr], y_paw[tr])
        oof_paw[va] = reg.predict(emb_paw[va])
    paw_rmse = float(root_mean_squared_error(y_paw, oof_paw))
    paw_rho = float(spearmanr(y_paw, oof_paw)[0])

    # 2. Species Probe AUC (Dog=1 vs Cat=0) on valid images
    valid_mask = has_img_adopt == 1
    y_species = (adopt_df["Type"].to_numpy() == 1).astype(int)
    oof_sp = np.zeros(len(adopt_df), dtype=float)
    for f in range(5):
        tr = (adopt_folds != f) & valid_mask
        va = (adopt_folds == f) & valid_mask
        clf = LogisticRegression(max_iter=500, random_state=42)
        clf.fit(emb_adopt[tr], y_species[tr])
        oof_sp[va] = clf.predict_proba(emb_adopt[va])[:, 1]
    species_auc = float(roc_auc_score(y_species[valid_mask], oof_sp[valid_mask]))

    # 3. Rescue Twin Retrieval Quality (val pets queried against train fold gallery)
    breeds = adopt_df["Breed1"].to_numpy()
    is_pure = (adopt_df["Breed2"].to_numpy() == 0) & (breeds != 307)
    sp_p3_list: list[float] = []
    breed_p5_list: list[float] = []
    for f in range(5):
        tr = (adopt_folds != f) & valid_mask
        va = (adopt_folds == f) & valid_mask
        gal_emb = emb_adopt[tr]
        gal_sp = y_species[tr]
        gal_br = breeds[tr]

        q_emb = emb_adopt[va]
        q_sp = y_species[va]
        q_br = breeds[va]
        q_pure = is_pure[va]

        sims = q_emb @ gal_emb.T
        top5 = np.argpartition(-sims, kth=5, axis=1)[:, :5]
        # Order top-5 accurately
        for i in range(len(q_emb)):
            idxs = top5[i]
            order = idxs[np.argsort(-sims[i, idxs])]
            sp_hits = (gal_sp[order[:3]] == q_sp[i]).mean()
            sp_p3_list.append(float(sp_hits))
            if q_pure[i]:
                br_hits = (gal_br[order[:5]] == q_br[i]).mean()
                breed_p5_list.append(float(br_hits))

    return {
        "pawpularity_oof_rmse": paw_rmse,
        "pawpularity_oof_spearman": paw_rho,
        "species_probe_auc": species_auc,
        "twin_species_precision_at_3": float(np.mean(sp_p3_list)),
        "twin_purebreed_precision_at_5": float(np.mean(breed_p5_list)),
    }


def export_and_bench_onnx(
    wrapper: nn.Module,
    data_cfg: dict[str, Any],
    sample_paths: list[Path],
    out_onnx_path: Path,
) -> dict[str, Any]:
    """Export wrapper to single-file FP32 ONNX, verify parity vs PyTorch, and benchmark CPU."""
    img_size = int(data_cfg["input_size"][1])
    cfg_dict = {
        "img_size": img_size,
        "crop_pct": float(data_cfg.get("crop_pct", 1.0)),
        "interpolation": str(data_cfg.get("interpolation", "bicubic")),
        "mean": [float(x) for x in data_cfg["mean"]],
        "std": [float(x) for x in data_cfg["std"]],
    }

    wrapper_cpu = wrapper.cpu().eval()
    dummy = torch.randn(1, 3, img_size, img_size, dtype=torch.float32)

    tmp_path = out_onnx_path.with_suffix(".tmp.onnx")
    torch.onnx.export(
        wrapper_cpu,
        dummy,
        str(tmp_path),
        input_names=["image"],
        output_names=["embedding"],
        dynamic_axes={"image": {0: "batch"}, "embedding": {0: "batch"}},
        opset_version=17,
        dynamo=False,
    )
    # Consolidate into a single self-contained ONNX file
    model_proto = onnx.load(str(tmp_path), load_external_data=True)
    onnx.save_model(model_proto, str(out_onnx_path), save_as_external_data=False)
    for p in tmp_path.parent.glob(tmp_path.name + "*"):
        p.unlink(missing_ok=True)

    # Parity check on 16 real images
    sess_opts = ort.SessionOptions()
    sess_opts.intra_op_num_threads = 2
    sess_opts.inter_op_num_threads = 1
    sess = ort.InferenceSession(str(out_onnx_path), sess_opts, providers=["CPUExecutionProvider"])

    cos_sims: list[float] = []
    batch_inputs = [preprocess_for_vision_onnx(p, cfg_dict) for p in sample_paths[:16]]
    with torch.no_grad():
        for xb_np in batch_inputs:
            pt_out = wrapper_cpu(torch.from_numpy(xb_np)).numpy()[0]
            ort_out = sess.run(["embedding"], {"image": xb_np})[0][0]
            cos_sims.append(float(np.dot(pt_out, ort_out)))

    # Warmup + latency benchmark (20 runs)
    x0 = batch_inputs[0]
    for _ in range(3):
        sess.run(["embedding"], {"image": x0})
    latencies: list[float] = []
    for i in range(20):
        t0 = time.perf_counter()
        sess.run(["embedding"], {"image": batch_inputs[i % len(batch_inputs)]})
        latencies.append((time.perf_counter() - t0) * 1000.0)

    fp32_size_mb = out_onnx_path.stat().st_size / (1024 * 1024)
    fp32_lat_ms = float(np.median(latencies))

    return {
        "config": cfg_dict,
        "fp32_size_mb": float(fp32_size_mb),
        "fp32_cpu_median_ms": fp32_lat_ms,
        "min_cosine_parity_vs_pt": float(np.min(cos_sims)),
        "mean_cosine_parity_vs_pt": float(np.mean(cos_sims)),
        "_batch_inputs": batch_inputs,
    }


def main() -> None:
    """Run two-backbone benchmark, extract embeddings, and export winning ONNX."""
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

    assert torch.cuda.is_available(), "CUDA GPU 0 is required for fast embedding extraction"
    assert torch.cuda.device_count() == 1, f"Expected 1 visible GPU (GPU 0), saw {torch.cuda.device_count()}"
    device = torch.device("cuda:0")
    print(f"Using device: {torch.cuda.get_device_name(0)}")

    adopt_df = pd.read_csv(RAW_ADOPTION / "train" / "train.csv")
    adopt_folds_df = pd.read_parquet(PROCESSED_DIR / "adoption_folds.parquet")
    assert (adopt_df["PetID"].to_numpy() == adopt_folds_df["PetID"].to_numpy()).all()
    adopt_folds = adopt_folds_df["fold"].to_numpy()

    paw_df = pd.read_csv(RAW_PAWPULARITY / "train.csv")
    paw_folds_df = pd.read_parquet(PROCESSED_DIR / "pawpularity_folds.parquet")
    assert (paw_df["Id"].to_numpy() == paw_folds_df["Id"].to_numpy()).all()
    paw_folds = paw_folds_df["fold"].to_numpy()

    adopt_paths: list[Path | None] = [
        (RAW_ADOPTION / "train_images" / f"{pid}-1.jpg")
        if (RAW_ADOPTION / "train_images" / f"{pid}-1.jpg").exists()
        else None
        for pid in adopt_df["PetID"]
    ]
    paw_paths: list[Path | None] = [
        RAW_PAWPULARITY / "train" / f"{pid}.jpg" for pid in paw_df["Id"]
    ]
    sample_real_paths = [p for p in paw_paths[:16] if p is not None and p.exists()]

    results: dict[str, Any] = {}
    onnx_candidates: dict[str, Path] = {}
    batch_inputs_by_name: dict[str, list[np.ndarray]] = {}

    for short_name, model_name in CANDIDATES:
        print(f"\n=== Benchmarking {short_name} ({model_name}) ===")
        backbone = timm.create_model(model_name, pretrained=True, num_classes=0)
        data_cfg = timm.data.resolve_model_data_config(backbone)
        transform = timm.data.create_transform(**data_cfg, is_training=False)
        img_size = int(data_cfg["input_size"][1])

        wrapper = L2NormalizedBackbone(backbone).to(device).eval()
        with torch.no_grad():
            emb_dim = int(wrapper(torch.randn(1, 3, img_size, img_size, device=device)).shape[1])
        print(f"  img_size={img_size}, emb_dim={emb_dim}")

        emb_adopt, has_img_adopt = extract_embeddings(
            wrapper, adopt_paths, transform, img_size, emb_dim, device
        )
        emb_paw, _ = extract_embeddings(
            wrapper, paw_paths, transform, img_size, emb_dim, device
        )

        np.save(PROCESSED_DIR / f"emb_{short_name}_adoption.npy", emb_adopt)
        np.save(PROCESSED_DIR / f"has_img_{short_name}_adoption.npy", has_img_adopt)
        np.save(PROCESSED_DIR / f"emb_{short_name}_pawpularity.npy", emb_paw)

        bench = benchmark_embeddings(
            emb_adopt, has_img_adopt, emb_paw, adopt_df, adopt_folds, paw_df, paw_folds
        )
        onnx_tmp = PROCESSED_DIR / f"{short_name}.onnx"
        onnx_info = export_and_bench_onnx(wrapper, data_cfg, sample_real_paths, onnx_tmp)
        batch_inputs_by_name[short_name] = onnx_info.pop("_batch_inputs")
        onnx_candidates[short_name] = onnx_tmp

        results[short_name] = {
            "model_name": model_name,
            "emb_dim": emb_dim,
            **bench,
            **onnx_info,
        }
        print(
            f"  Pawpularity RMSE={bench['pawpularity_oof_rmse']:.4f}, "
            f"Spearman={bench['pawpularity_oof_spearman']:.4f} | "
            f"Species AUC={bench['species_probe_auc']:.4f} | "
            f"Twin Sp@3={bench['twin_species_precision_at_3']:.4f} | "
            f"ONNX={onnx_info['fp32_size_mb']:.1f}MB @ {onnx_info['fp32_cpu_median_ms']:.1f}ms"
        )

    # Select winner per plan criteria
    mn = results["mobilenetv3"]
    cl = results["clip_vit_b32"]
    rmse_gain = mn["pawpularity_oof_rmse"] - cl["pawpularity_oof_rmse"]
    if rmse_gain >= 0.5 and cl["fp32_cpu_median_ms"] < 60.0:
        winner = "clip_vit_b32"
    else:
        winner = "mobilenetv3"

    win_res = results[winner]
    win_onnx = onnx_candidates[winner]
    final_onnx = ARTIFACTS_DIR / "vision_encoder.onnx"

    # Test dynamic INT8 quantization on winning ONNX
    int8_path = PROCESSED_DIR / f"{winner}_int8.onnx"
    use_int8 = False
    int8_stats: dict[str, Any] = {}
    try:
        quantize_dynamic(
            model_input=str(win_onnx),
            model_output=str(int8_path),
            weight_type=QuantType.QUInt8,
        )
        sess_opts = ort.SessionOptions()
        sess_opts.intra_op_num_threads = 2
        sess_opts.inter_op_num_threads = 1
        sess_fp32 = ort.InferenceSession(str(win_onnx), sess_opts, providers=["CPUExecutionProvider"])
        sess_int8 = ort.InferenceSession(str(int8_path), sess_opts, providers=["CPUExecutionProvider"])

        b_in = batch_inputs_by_name[winner]
        sims = []
        for xb in b_in:
            v1 = sess_fp32.run(["embedding"], {"image": xb})[0][0]
            v2 = sess_int8.run(["embedding"], {"image": xb})[0][0]
            sims.append(float(np.dot(v1, v2)))
        for _ in range(3):
            sess_int8.run(["embedding"], {"image": b_in[0]})
        lats = []
        for i in range(20):
            t0 = time.perf_counter()
            sess_int8.run(["embedding"], {"image": b_in[i % len(b_in)]})
            lats.append((time.perf_counter() - t0) * 1000.0)

        int8_lat = float(np.median(lats))
        int8_mean_cos = float(np.mean(sims))
        int8_size_mb = int8_path.stat().st_size / (1024 * 1024)
        int8_stats = {
            "int8_size_mb": float(int8_size_mb),
            "int8_cpu_median_ms": int8_lat,
            "int8_mean_cos_vs_fp32": int8_mean_cos,
        }
        if int8_mean_cos > 0.995 and int8_lat < win_res["fp32_cpu_median_ms"]:
            use_int8 = True
    except Exception as e:
        int8_stats = {"int8_error": str(e)}

    chosen_src = int8_path if use_int8 else win_onnx
    final_onnx.write_bytes(chosen_src.read_bytes())

    vision_config = {
        "short_name": winner,
        "model_name": win_res["model_name"],
        "emb_dim": win_res["emb_dim"],
        "quantized_int8": use_int8,
        "size_mb": float(final_onnx.stat().st_size / (1024 * 1024)),
        "cpu_latency_ms": int8_stats["int8_cpu_median_ms"] if use_int8 else win_res["fp32_cpu_median_ms"],
        **win_res["config"],
    }
    with open(ARTIFACTS_DIR / "vision_config.json", "w", encoding="utf-8") as f:
        json.dump(vision_config, f, indent=2)

    benchmark_out = {
        "candidates": results,
        "winner": winner,
        "rmse_gain_clip_over_mobilenet": float(rmse_gain),
        "int8_evaluation": int8_stats,
        "selected_int8": use_int8,
        "vision_config": vision_config,
    }
    with open(PROCESSED_DIR / "backbone_benchmark.json", "w", encoding="utf-8") as f:
        json.dump(benchmark_out, f, indent=2)

    print(f"\nWinner selected: {winner} (INT8={use_int8}), saved to {final_onnx} ({vision_config['size_mb']:.1f} MB, {vision_config['cpu_latency_ms']:.1f} ms)")


if __name__ == "__main__":
    main()

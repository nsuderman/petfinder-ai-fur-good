"""Shared CPU-only image heuristics, perceptual hashing, and ONNX vision preprocessing."""

from __future__ import annotations

import io
from pathlib import Path
from typing import Union

import imagehash
import numpy as np
from PIL import Image

IMAGE_HEURISTIC_NAMES = [
    "img_width",
    "img_height",
    "img_aspect",
    "img_area",
    "img_bytes",
    "bright_mean",
    "bright_std",
    "sat_mean",
    "grad_all",
    "grad_center",
    "center_sharpness_ratio",
    "center_bright",
]

ImageInput = Union[str, Path, bytes, Image.Image]


def open_rgb_image(source: ImageInput) -> tuple[Image.Image, float]:
    """Load an RGB PIL Image and return (image, byte_size)."""
    if isinstance(source, Image.Image):
        return source.convert("RGB"), 0.0
    if isinstance(source, (bytes, bytearray)):
        buf = io.BytesIO(source)
        im = Image.open(buf)
        im.load()
        return im.convert("RGB"), float(len(source))
    p = Path(source)
    fsize = float(p.stat().st_size) if p.exists() else 0.0
    with Image.open(p) as im:
        im.load()
        return im.convert("RGB"), fsize


def compute_image_heuristics(source: ImageInput, known_bytes: float | None = None) -> np.ndarray:
    """Compute the 12 lightweight CPU image quality heuristics (zero PyTorch dependency)."""
    try:
        rgb, fsize = open_rgb_image(source)
        if known_bytes is not None and known_bytes > 0:
            fsize = float(known_bytes)
        w, h = rgb.size
        small = rgb.resize((128, 128), Image.Resampling.BILINEAR)
        arr = np.asarray(small, dtype=np.float32) / 255.0

        gray = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
        bright_mean = float(np.mean(gray))
        bright_std = float(np.std(gray))
        max_c = np.max(arr, axis=2)
        min_c = np.min(arr, axis=2)
        sat_mean = float(np.mean((max_c - min_c) / (max_c + 1e-6)))

        gx = np.abs(np.diff(gray, axis=1))
        gy = np.abs(np.diff(gray, axis=0))
        grad_all = 0.5 * (float(np.mean(gx)) + float(np.mean(gy)))

        c_gray = gray[32:96, 32:96]
        cgx = np.abs(np.diff(c_gray, axis=1))
        cgy = np.abs(np.diff(c_gray, axis=0))
        grad_center = 0.5 * (float(np.mean(cgx)) + float(np.mean(cgy)))
        center_ratio = grad_center / (grad_all + 1e-6)
        center_bright = float(np.mean(c_gray))

        return np.array(
            [
                float(w),
                float(h),
                float(w) / max(float(h), 1.0),
                float(w * h),
                fsize,
                bright_mean,
                bright_std,
                sat_mean,
                grad_all,
                grad_center,
                center_ratio,
                center_bright,
            ],
            dtype=np.float32,
        )
    except Exception:
        return np.zeros(len(IMAGE_HEURISTIC_NAMES), dtype=np.float32)


def compute_phash_packed(source: ImageInput) -> tuple[np.ndarray, str] | tuple[None, None]:
    """Compute 64-bit perceptual hash as (uint8[8], hex_str)."""
    try:
        rgb, _ = open_rgb_image(source)
        h = imagehash.phash(rgb)
        bits = h.hash.flatten().astype(np.uint8)
        return np.packbits(bits), str(h)
    except Exception:
        return None, None


def preprocess_for_vision_onnx(source: ImageInput, config: dict) -> np.ndarray:
    """Preprocess an image into (1, 3, H, W) float32 matching timm data config."""
    rgb, _ = open_rgb_image(source)
    img_size = int(config["img_size"])
    crop_pct = float(config.get("crop_pct", 1.0))
    interp_name = str(config.get("interpolation", "bicubic")).lower()
    resample = (
        Image.Resampling.BICUBIC
        if "bicubic" in interp_name
        else Image.Resampling.BILINEAR
    )

    # Match timm Resize(int(img_size / crop_pct)) on shortest edge + CenterCrop(img_size)
    scale_size = int(round(img_size / crop_pct)) if crop_pct < 1.0 else img_size
    w, h = rgb.size
    if w <= h:
        new_w = scale_size
        new_h = max(int(round(h * (scale_size / max(w, 1)))), img_size)
    else:
        new_h = scale_size
        new_w = max(int(round(w * (scale_size / max(h, 1)))), img_size)

    resized = rgb.resize((new_w, new_h), resample)
    left = max((new_w - img_size) // 2, 0)
    top = max((new_h - img_size) // 2, 0)
    cropped = resized.crop((left, top, left + img_size, top + img_size))

    arr = np.asarray(cropped, dtype=np.float32) / 255.0
    mean = np.array(config["mean"], dtype=np.float32).reshape(1, 1, 3)
    std = np.array(config["std"], dtype=np.float32).reshape(1, 1, 3)
    norm = (arr - mean) / std
    chw = np.transpose(norm, (2, 0, 1))
    return np.expand_dims(chw, axis=0).astype(np.float32)

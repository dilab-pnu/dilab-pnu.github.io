"""Generate 4:4.4 member portrait WebP and 512x256 equirectangular MetaLab head UV.

Usage:
    python tools/portraits/bake_member_face_uv.py --input path/to/portrait.jpg --id 14
"""

import argparse
from pathlib import Path
import sys
import numpy as np
from PIL import Image
from scipy import ndimage

PORTRAITS_DIR = Path(__file__).resolve().parent
REPO_ROOT = PORTRAITS_DIR.parents[1]
ASSETS_DIR = REPO_ROOT / "assets"

sys.path.insert(0, str(PORTRAITS_DIR))
from unify_backgrounds import build_studio_field, compute_bg_mask_and_weights  # noqa: E402


def sample_rgb_hex(arr: np.ndarray, x0: int, y0: int, x1: int, y1: int) -> tuple[int, int, int]:
    sub = arr[max(0, y0) : max(1, y1), max(0, x0) : max(1, x1)]
    med = np.median(sub, axis=(0, 1))
    return tuple(int(round(v)) for v in med)


def detect_face_box(arr_uint8: np.ndarray) -> tuple[float, float, float, float]:
    """Lightweight YCbCr skin-cluster portrait box estimator matching MetaLab UV proportions."""
    h, w, _ = arr_uint8.shape
    scan_h = max(1, int(h * 0.72))
    sub = arr_uint8[:scan_h, :, :].astype(np.float32)
    r, g, b = sub[:, :, 0], sub[:, :, 1], sub[:, :, 2]
    y_lum = 0.299 * r + 0.587 * g + 0.114 * b
    cb = 128.0 - 0.168736 * r - 0.331264 * g + 0.5 * b
    cr = 128.0 + 0.5 * r - 0.418688 * g - 0.081312 * b
    mask = (y_lum > 65.0) & (cb >= 77.0) & (cb <= 127.0) & (cr >= 133.0) & (cr <= 173.0)

    ys, xs = np.nonzero(mask)
    if len(xs) < 100:
        return w * 0.25, h * 0.18, w * 0.50, h * 0.38
    x0, x1 = np.percentile(xs, [10, 90])
    y0, y1 = np.percentile(ys, [6, 85])
    bw = max(32.0, float(x1 - x0))
    bh = min(bw * 1.15, max(32.0, float(y1 - y0)))
    return float(x0), float(y0), bw, bh


def build_member_portrait(src_path: Path, out_portrait: Path, target_rgb=(228.0, 230.0, 234.0)) -> None:
    orig = np.array(Image.open(src_path).convert("RGB"))
    h, w, _ = orig.shape
    target_aspect = 0.909  # 582 / 640 (.member-photo 4:4.4)
    desired_h = int(round(w / target_aspect))
    if desired_h <= h:
        y_start = max(0, int((h - desired_h) * 0.16))
        y_end = min(h, y_start + desired_h)
        cropped = orig[y_start:y_end, :, :]
    else:
        desired_w = int(round(h * target_aspect))
        x_start = max(0, (w - desired_w) // 2)
        cropped = orig[:, x_start : x_start + desired_w, :]

    bg_mask, w_bg, orig_bg_local = compute_bg_mask_and_weights(
        cropped, tol=22.0, edge_thresh=16.0, max_side_y=0.72, max_chroma=18.0
    )
    target_field = build_studio_field(
        orig_bg_local, bg_mask, np.array(target_rgb, dtype=np.float32), preserve_falloff=0.50
    )
    f = cropped.astype(np.float32)
    gain = np.clip(target_field / np.maximum(orig_bg_local, 2.0), 0.72, 1.25)
    graded = np.clip(f * gain, 0.0, 255.0)
    comp = (1.0 - w_bg[:, :, None]) * f + w_bg[:, :, None] * graded

    im_out = Image.fromarray(np.clip(np.round(comp), 0, 255).astype(np.uint8))
    im_out = im_out.resize((582, 640), Image.Resampling.LANCZOS)
    im_out.save(out_portrait, format="WEBP", quality=92, method=6)
    print(f"SAVED portrait {out_portrait}: {im_out.size}")


def build_face_uv(src_path: Path, out_uv: Path, face_box=None) -> None:
    im = Image.open(src_path).convert("RGB")
    arr = np.array(im).astype(np.float32)
    nat_h, nat_w, _ = arr.shape

    if face_box is None:
        bx, by, bw, bh = detect_face_box(arr.astype(np.uint8))
    else:
        bx, by, bw, bh = face_box

    hair_x0, hair_x1 = int(bx + bw * 0.25), int(bx + bw * 0.75)
    hair_y0, hair_y1 = max(0, int(by - bh * 0.36)), max(8, int(by - bh * 0.12))
    hair_rgb = sample_rgb_hex(arr.astype(np.uint8), hair_x0, hair_y0, hair_x1, hair_y1)
    skin_rgb = sample_rgb_hex(
        arr.astype(np.uint8),
        int(bx + bw * 0.26),
        int(by + bh * 0.55),
        int(bx + bw * 0.74),
        int(by + bh * 0.85),
    )

    # Mask top studio background to dark hair tone to avoid halo artifacts on 3D head spheres.
    lum = arr.mean(axis=2)
    chroma = arr.max(axis=2) - arr.min(axis=2)
    bg_seed = (lum > 190.0) & (chroma < 28.0)
    bg_seed[int(by + bh * 0.08) :, int(bx * 0.90) : int(bx + bw * 1.08)] = False
    labeled, _ = ndimage.label(bg_seed)
    top_labels = np.unique(labeled[:40, :][labeled[:40, :] > 0])
    outer_bg = np.isin(labeled, top_labels)
    outer_bg_soft = ndimage.gaussian_filter(outer_bg.astype(np.float32), sigma=3.0)
    arr_clean = arr * (1.0 - outer_bg_soft[:, :, None]) + np.array(hair_rgb)[None, None, :] * outer_bg_soft[:, :, None]
    im_clean = Image.fromarray(np.clip(np.round(arr_clean), 0, 255).astype(np.uint8))

    cx = bx + bw * 0.50
    cy = by + bh * 0.45
    crop_size = max(bw * 1.37, bh * 1.32)
    half_crop = crop_size * 0.50

    sx, sy = max(0.0, cx - half_crop), max(0.0, cy - half_crop)
    ex, ey = min(float(nat_w), cx + half_crop), min(float(nat_h), cy + half_crop)
    sw, sh = ex - sx, ey - sy

    out_w, out_h = 512, 256
    uv_arr = np.zeros((out_h, out_w, 3), dtype=np.float32)
    uv_arr[:184, :, :] = np.array(hair_rgb, dtype=np.float32)
    uv_arr[194:, :, :] = np.array(skin_rgb, dtype=np.float32)
    for y in range(174, 204):
        t = (y - 174.0) / 30.0
        uv_arr[y, :, :] = (1.0 - t) * np.array(hair_rgb) + t * np.array(skin_rgb)

    tmp_size = 240
    tmp = Image.new("RGB", (tmp_size, tmp_size), skin_rgb)
    cropped_pil = im_clean.crop((int(round(sx)), int(round(sy)), int(round(ex)), int(round(ey))))
    dest_scale = tmp_size / crop_size
    dx = int(round((sx - (cx - half_crop)) * dest_scale))
    dy = int(round((sy - (cy - half_crop)) * dest_scale))
    dw = max(1, int(round(sw * dest_scale)))
    dh = max(1, int(round(sh * dest_scale)))
    tmp.paste(cropped_pil.resize((dw, dh), Image.Resampling.LANCZOS), (dx, dy))

    yy, xx = np.ogrid[:tmp_size, :tmp_size]
    half = tmp_size * 0.5
    rr = np.hypot((xx - half) / (half * 0.92), (yy - half) / (half * 0.96))
    alpha = np.where(rr >= 1.0, 0.0, np.where(rr > 0.76, 0.5 * (1.0 + np.cos(np.pi * (rr - 0.76) / 0.24)), 1.0))

    tmp_resized = np.array(tmp.resize((228, 200), Image.Resampling.LANCZOS), dtype=np.float32)
    alpha_resized = (
        np.array(
            Image.fromarray(np.clip(alpha * 255.0, 0, 255).astype(np.uint8)).resize(
                (228, 200), Image.Resampling.BILINEAR
            ),
            dtype=np.float32,
        )
        / 255.0
    )

    px0, py0 = 256 - 114, 128 - 100
    a3 = alpha_resized[:, :, None]
    uv_arr[py0 : py0 + 200, px0 : px0 + 228] = (
        a3 * tmp_resized + (1.0 - a3) * uv_arr[py0 : py0 + 200, px0 : px0 + 228]
    )

    uv_img = Image.fromarray(np.clip(np.round(uv_arr), 0, 255).astype(np.uint8), mode="RGB")
    uv_img.save(out_uv, format="JPEG", quality=92)
    print(f"SAVED UV {out_uv}: {uv_img.size}, hair={hair_rgb}, skin={skin_rgb}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Bake 4:4.4 member portrait and MetaLab head UV.")
    parser.add_argument("--input", required=True, help="Path to source portrait image")
    parser.add_argument("--id", required=True, help="Two-digit member asset ID, e.g. 14")
    args = parser.parse_args()

    src_path = Path(args.input).resolve()
    out_portrait = ASSETS_DIR / f"members_{args.id}.webp"
    out_uv = ASSETS_DIR / f"face_uv_{args.id}.jpg"
    build_member_portrait(src_path, out_portrait)
    build_face_uv(src_path, out_uv)


if __name__ == "__main__":
    main()

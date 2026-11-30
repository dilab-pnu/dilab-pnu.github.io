import os
import shutil
import numpy as np
from PIL import Image
from scipy import ndimage

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
ASSETS = str(REPO_ROOT / "assets")
BACKUP = os.path.join(ASSETS, "orig_members")
os.makedirs(BACKUP, exist_ok=True)


def ensure_backup(fname):
    src = os.path.join(ASSETS, fname)
    dst = os.path.join(BACKUP, fname)
    if not os.path.exists(dst):
        shutil.copyfile(src, dst)
    return dst


def crop_inner_portrait(arr, inner_x, target_aspect=0.909):
    """Crop out solid left/right padding bars starting at y=0 (no top hair cut), matching card aspect."""
    if inner_x is None:
        return arr
    h, w, _ = arr.shape
    x0, x1 = inner_x
    inner_w = x1 - x0
    y1 = min(h, int(round(inner_w / target_aspect)))
    return arr[0:y1, x0:x1]


def build_studio_field(orig_bg_local, bg_mask, target_rgb, preserve_falloff=0.50):
    """Build studio background target preserving half of original smooth vignette/falloff."""
    mean_orig = np.median(orig_bg_local[bg_mask], axis=0)
    # Center-biased smooth variation of original background
    smooth_orig = np.zeros_like(orig_bg_local)
    for c in range(3):
        smooth_orig[:, :, c] = ndimage.gaussian_filter(orig_bg_local[:, :, c], sigma=28.0)
    delta = (smooth_orig - mean_orig[None, None, :]) * preserve_falloff
    field = np.zeros_like(orig_bg_local)
    for c in range(3):
        field[:, :, c] = np.clip(target_rgb[c] + delta[:, :, c], 0.0, 255.0)
    return field


def compute_bg_mask_and_weights(arr, tol=28.0, edge_thresh=18.0, max_side_y=0.85, max_chroma=None, lum_guard=False):
    h, w, _ = arr.shape
    f = arr.astype(np.float32)

    refs = [
        np.median(f[4:20, 4:22], axis=(0, 1)),
        np.median(f[4:20, w // 2 - 20 : w // 2 + 20], axis=(0, 1)),
        np.median(f[4:20, w - 22 : w - 4], axis=(0, 1)),
    ]
    for frac in (0.25, 0.45, 0.65, 0.78):
        if frac <= max_side_y:
            ry = int(h * frac)
            refs.append(np.median(f[ry - 8 : ry + 8, 4:18], axis=(0, 1)))
            refs.append(np.median(f[ry - 8 : ry + 8, w - 18 : w - 4], axis=(0, 1)))

    tl_ref = refs[0]
    tr_ref = refs[2]
    filtered_refs = [tl_ref, tr_ref]
    for r in refs:
        if min(np.linalg.norm(r - tl_ref), np.linalg.norm(r - tr_ref)) < 58.0:
            filtered_refs.append(r)

    col_dist = np.full((h, w), 1e9, dtype=np.float32)
    for r in filtered_refs:
        d = np.linalg.norm(f - r[None, None, :], axis=2)
        col_dist = np.minimum(col_dist, d)

    lum = 0.299 * f[:, :, 0] + 0.587 * f[:, :, 1] + 0.114 * f[:, :, 2]
    gx = ndimage.sobel(lum, axis=1)
    gy = ndimage.sobel(lum, axis=0)
    grad = np.hypot(gx, gy) / 4.0

    cand = (col_dist < tol) & (grad < edge_thresh)
    if max_chroma is not None:
        chroma = np.max(f, axis=2) - np.min(f, axis=2)
        cand = cand & (chroma < max_chroma)

    seeds = np.zeros((h, w), dtype=bool)
    seeds[0:4, :] = True
    lim_y = int(h * max_side_y)
    seeds[0:lim_y, 0:4] = True
    seeds[0:lim_y, w - 4 : w] = True

    cand_with_seeds = cand | (seeds & (col_dist < tol * 1.35))
    labeled, _ = ndimage.label(cand_with_seeds)
    seed_labels = np.unique(labeled[seeds & (labeled > 0)])
    bg_mask = np.isin(labeled, seed_labels)
    bg_mask = ndimage.binary_closing(bg_mask, iterations=2)

    # Zero binary dilation; feather gently around exterior boundary
    dist_outside = ndimage.distance_transform_edt(~bg_mask)
    soft_affinity = np.exp(-0.5 * (col_dist / max(tol * 0.78, 1.0)) ** 2)
    boundary_band = np.where(bg_mask, 1.0, np.where(dist_outside <= 7.0, soft_affinity * (1.0 - dist_outside / 8.0), 0.0))
    w_bg = ndimage.gaussian_filter(boundary_band.astype(np.float32), sigma=4.0)

    # Protect deep interior, face skin (R-B > 18), and optionally dark hair/clothing
    deep_fg = ndimage.binary_erosion(~bg_mask, iterations=6)
    fg_protect = ndimage.gaussian_filter(deep_fg.astype(np.float32), sigma=3.5)
    skin = (f[:, :, 0] - f[:, :, 2]) > 18.0
    skin_soft = ndimage.gaussian_filter((skin & (~bg_mask)).astype(np.float32), sigma=3.0)
    w_bg = w_bg * np.clip(1.0 - fg_protect, 0.0, 1.0) * np.clip(1.0 - skin_soft * 0.9, 0.0, 1.0)

    if lum_guard:
        # Smoothstep(75, 130, lum) protects dark hair/shirt when lifting backdrop brightness
        t = np.clip((lum - 75.0) / (130.0 - 75.0), 0.0, 1.0)
        smooth_l = t * t * (3.0 - 2.0 * t)
        w_bg = w_bg * smooth_l

    deep_bg = ndimage.binary_erosion(bg_mask, iterations=3)
    w_bg[deep_bg] = 1.0
    w_bg = np.clip(w_bg, 0.0, 1.0)

    # Local original background estimate (sigma=3 near edges, fallback median outside)
    bg_pix = f * bg_mask[:, :, None]
    denom = ndimage.gaussian_filter(bg_mask.astype(np.float32), sigma=3.0) + 1e-5
    orig_bg_local = np.zeros_like(f)
    for c in range(3):
        orig_bg_local[:, :, c] = ndimage.gaussian_filter(bg_pix[:, :, c], sigma=3.0) / denom
    fallback_rgb = np.median(filtered_refs, axis=0)
    low_conf = denom < 0.05
    for c in range(3):
        orig_bg_local[:, :, c] = np.where(low_conf, fallback_rgb[c], orig_bg_local[:, :, c])

    return bg_mask, w_bg, orig_bg_local


GEN_07 = os.path.join(BACKUP, "members_07_gen_v3.jpg")


def reconstruct_members_07(arr):
    """Composite 100% untouched original face/bangs/collar with AI-outpainted hair crown & knit sleeve seams."""
    orig = arr[:-22, :, :]
    gen_arr = np.array(Image.open(GEN_07).convert("RGB")).astype(np.float32)
    gh, gw, _ = gen_arr.shape

    # Exact sub-pixel alignment (orig[:-22] at scale=0.78325 maps origin to (38, 107) on 1024x1024 gen)
    sc = 0.78325
    oh, ow, _ = orig.shape
    rw, rh = int(round(ow * sc)), int(round(oh * sc))
    orig_resized = np.array(Image.fromarray(orig).resize((rw, rh), Image.Resampling.LANCZOS)).astype(np.float32)

    ox = int(round(359 - 410 * sc))  # ~38
    oy = int(round(256 - 190 * sc))  # ~107

    # Match black knit luminance smoothly between original sweater interior and generated sleeves
    y_lo, y_hi = min(gh, oy + int(round(780 * sc))), min(gh, oy + int(round(920 * sc)))
    orig_knit = np.median(orig_resized[y_lo - oy : y_hi - oy, int(round(320 * sc)) : int(round(880 * sc))], axis=(0, 1))
    gen_knit = np.median(gen_arr[y_lo:y_hi, ox + int(round(320 * sc)) : ox + int(round(880 * sc))], axis=(0, 1))
    knit_scale = np.clip(orig_knit / np.maximum(gen_knit, 1.0), 0.75, 1.25)

    gen_adj = np.copy(gen_arr)
    # Apply subtle knit color match strictly on dark sweater pixels (lum < 70)
    gen_lum = gen_arr.mean(axis=2)
    dark_mask = ndimage.gaussian_filter((gen_lum < 75.0).astype(np.float32), sigma=2.5)
    # Keep crown hair untouched (y < 420)
    dark_mask[:420, :] = 0.0
    gen_adj = gen_arr * (1.0 - dark_mask[:, :, None]) + np.clip(gen_arr * knit_scale[None, None, :], 0, 255) * dark_mask[:, :, None]

    # Restrict face/neck/shirt placement strictly to foreground pixels (zero sky-blue backdrop bleed)
    oy1 = min(gh, oy + rh)
    ox1 = min(gw, ox + rw)
    sky_rgb = np.array([181.0, 222.0, 255.0], dtype=np.float32)
    fg_orig = np.linalg.norm(orig_resized[: oy1 - oy, : ox1 - ox] - sky_rgb[None, None, :], axis=2) > 38.0
    fg_orig = ndimage.binary_erosion(fg_orig, iterations=2)

    place = np.zeros((gh, gw), dtype=np.float32)
    place[oy:oy1, ox:ox1] = fg_orig.astype(np.float32)
    roi = np.zeros((gh, gw), dtype=np.float32)
    x_l = ox + int(round(212 * sc))
    x_r = ox + int(round(1020 * sc))
    y_t = oy + int(round(14 * sc))
    y_b = oy1
    roi[y_t:y_b, x_l:x_r] = 1.0
    alpha = ndimage.gaussian_filter(place * roi, sigma=4.0) * roi

    comp = np.copy(gen_adj)
    sub_a = alpha[oy:oy1, ox:ox1, None]
    comp[oy:oy1, ox:ox1] = sub_a * orig_resized[: oy1 - oy, : ox1 - ox] + (1.0 - sub_a) * gen_adj[oy:oy1, ox:ox1]

    # Crop slightly from left & right (~46px each) -> 932x1024 (aspect 0.910 matching .member-photo card)
    return np.clip(comp[:, 46 : gw - 46], 0, 255).astype(np.uint8)


def grade_portrait(
    fname,
    target_rgb,
    tol=28.0,
    edge_thresh=18.0,
    max_side_y=0.84,
    max_chroma=None,
    inner_x=None,
    lum_guard=False,
    pre_fn=None,
):
    orig_path = ensure_backup(fname)
    arr = np.array(Image.open(orig_path).convert("RGB"))
    if pre_fn is not None:
        arr = pre_fn(arr)
    arr = crop_inner_portrait(arr, inner_x=inner_x, target_aspect=0.909)
    f = arr.astype(np.float32)

    bg_mask, w_bg, orig_bg_local = compute_bg_mask_and_weights(
        arr, tol=tol, edge_thresh=edge_thresh, max_side_y=max_side_y, max_chroma=max_chroma, lum_guard=lum_guard
    )
    target_field = build_studio_field(orig_bg_local, bg_mask, np.array(target_rgb, dtype=np.float32), preserve_falloff=0.50)

    orig_lum = np.mean(np.median(orig_bg_local[bg_mask], axis=0))
    tgt_lum = float(np.mean(target_rgb))

    if tgt_lum <= orig_lum + 8.0:
        # Multiplicative gain keeps dark fine hair wisps natural without bright fringes
        gain = target_field / np.maximum(orig_bg_local, 2.0)
        gain = np.clip(gain, 0.55, 1.35)
        graded = np.clip(f * gain, 0.0, 255.0)
    else:
        # Gentle luminance-guarded additive lift when brightening backdrop (e.g. members_13)
        graded = np.clip(f + (target_field - orig_bg_local), 0.0, 255.0)

    comp = (1.0 - w_bg[:, :, None]) * f + w_bg[:, :, None] * graded
    out = Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8))
    out_path = os.path.join(ASSETS, fname)
    if fname.lower().endswith(".png"):
        out.save(out_path, format="PNG")
    else:
        out.save(out_path, format="JPEG", quality=95)
    print(f"Graded {fname} -> mean target {target_rgb} (orig_lum={orig_lum:.1f})")


def main():
    # Keep reference anchor portraits 100% untouched from orig_members/
    shutil.copyfile(ensure_backup("members_04.jpg"), os.path.join(ASSETS, "members_04.jpg"))
    shutil.copyfile(ensure_backup("members_08.jpg"), os.path.join(ASSETS, "members_08.jpg"))
    print("Copied untouched reference anchors members_04.jpg and members_08.jpg")

    # 1. Ph.D. & Integrated M.S./Ph.D. -> cool slate-blue point tint adapted to each photo's native lightness
    grade_portrait("members_02.png", [216, 225, 231], tol=48.0, edge_thresh=22.0, max_side_y=0.95, inner_x=(56, 630))
    grade_portrait("members_03.jpg", [220, 229, 234], tol=28.0, edge_thresh=18.0, max_side_y=0.78)
    grade_portrait("members_05.png", [226, 235, 240], tol=46.0, edge_thresh=30.0, max_side_y=0.80, max_chroma=20.0)
    grade_portrait("members_06.png", [213, 222, 228], tol=28.0, edge_thresh=18.0, max_side_y=0.82, inner_x=(64, 713))
    grade_portrait("members_07.png", [212, 221, 227], tol=38.0, edge_thresh=20.0, max_side_y=0.80, inner_x=None, pre_fn=reconstruct_members_07)

    # 2. Integrated B.S./M.S. -> soft pearl / warm ivory off-white adapted per photo
    grade_portrait("members_09.png", [249, 249, 251], tol=20.0, edge_thresh=16.0, max_side_y=0.80, inner_x=(83, 811))
    grade_portrait("members_10.jpg", [240, 241, 243], tol=30.0, edge_thresh=18.0, max_side_y=0.80)
    grade_portrait("members_11.jpg", [241, 242, 245], tol=28.0, edge_thresh=18.0, max_side_y=0.80)

    # 3. Undergraduate Researchers -> cool silver-gray adapted between bright cardigan & dark top
    grade_portrait("members_12.png", [228, 230, 234], tol=18.0, edge_thresh=14.0, max_side_y=0.68, max_chroma=16.0, inner_x=(112, 1173))
    grade_portrait("members_13.jpg", [192, 194, 197], tol=44.0, edge_thresh=20.0, max_side_y=0.84, max_chroma=14.0, lum_guard=True)


if __name__ == "__main__":
    main()

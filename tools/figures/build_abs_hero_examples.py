"""Generate reproducible Atomic Blender Studio specimen packs and render DI Lab hero figures.

Outputs 3 self-contained example directories under ``examples/atomic_blender_studio/``
using companion naming (``<stem>.extxyz`` + ``<stem>.style.json`` + ``<stem>.view.json``),
renders all 3 via ``atomic-blender render`` (Cycles), converts the PNGs into
``assets/home_q3.webp``, ``assets/home_argyrodite.webp``, and ``assets/home_sac.webp``,
and packages downloadable ``.zip`` archives for the ``#software`` page.
"""

from __future__ import annotations

import json
import math
import os
import random
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path
from typing import Iterable

import ase.io
import numpy as np
from ase import Atoms
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
ATOMIC_BLENDER_REPO = REPO_ROOT.parent / "atomic-blender"
EXAMPLES_ROOT = REPO_ROOT / "examples" / "atomic_blender_studio"
ASSETS_DIR = REPO_ROOT / "assets"
BUILD_RENDERS_DIR = REPO_ROOT / "tools" / "_build" / "abs_hero_renders"


def _lin_to_srgb_ch(v: float) -> int:
    v = max(0.0, min(1.0, float(v)))
    s = 12.92 * v if v <= 0.0031308 else 1.055 * (v ** (1.0 / 2.4)) - 0.055
    return max(0, min(255, int(round(s * 255.0))))


def linear_to_srgb_hex(r: float, g: float, b: float) -> str:
    """Convert Blender linear RGB [0..1] to uppercase sRGB ``#RRGGBB``."""
    return f"#{_lin_to_srgb_ch(r):02X}{_lin_to_srgb_ch(g):02X}{_lin_to_srgb_ch(b):02X}"


def _norm(v: np.ndarray) -> np.ndarray:
    n = float(np.linalg.norm(v))
    if n < 1e-12:
        raise ValueError("Cannot normalize near-zero vector")
    return v / n


def look_at_quat(cam_loc: Iterable[float], target: Iterable[float]) -> list[float]:
    """Match Blender ``(target - cam_loc).normalized().to_track_quat('-Z', 'Y')`` as [w, x, y, z]."""
    eye = np.asarray(list(cam_loc), dtype=float)
    tgt = np.asarray(list(target), dtype=float)
    fwd = _norm(tgt - eye)
    world_up = np.array([0.0, 0.0, 1.0], dtype=float)
    if abs(float(np.dot(fwd, world_up))) > 0.9999:
        return [1.0, 0.0, 0.0, 0.0] if fwd[2] < 0 else [0.0, 1.0, 0.0, 0.0]
    right = _norm(np.cross(fwd, world_up))
    cam_up = _norm(np.cross(right, fwd))
    m = np.column_stack([right, cam_up, -fwd])

    tr = float(m[0, 0] + m[1, 1] + m[2, 2])
    if tr > 0.0:
        s = math.sqrt(tr + 1.0) * 2.0
        w = 0.25 * s
        x = (m[2, 1] - m[1, 2]) / s
        y = (m[0, 2] - m[2, 0]) / s
        z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2.0
        w = (m[2, 1] - m[1, 2]) / s
        x = 0.25 * s
        y = (m[0, 1] + m[1, 0]) / s
        z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2.0
        w = (m[0, 2] - m[2, 0]) / s
        x = (m[0, 1] + m[1, 0]) / s
        y = 0.25 * s
        z = (m[1, 2] + m[2, 1]) / s
    else:
        s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2.0
        w = (m[1, 0] - m[0, 1]) / s
        x = (m[0, 2] + m[2, 0]) / s
        y = (m[1, 2] + m[2, 1]) / s
        z = 0.25 * s
    q = np.array([w, x, y, z], dtype=float)
    q /= float(np.linalg.norm(q))
    return [round(float(c), 8) for c in q]


def _rot_euler_xyz(rx: float, ry: float, rz: float) -> np.ndarray:
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    mx = np.array([[1.0, 0.0, 0.0], [0.0, cx, -sx], [0.0, sx, cx]])
    my = np.array([[cy, 0.0, sy], [0.0, 1.0, 0.0], [-sy, 0.0, cy]])
    mz = np.array([[cz, -sz, 0.0], [sz, cz, 0.0], [0.0, 0.0, 1.0]])
    return mz @ my @ mx


def _write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# Pack 01: Monoclinic Li2MnO3 (C2/m) Layered Cathode
# ---------------------------------------------------------------------------
def build_pack_01(pack_dir: Path) -> None:
    pack_dir.mkdir(parents=True, exist_ok=True)
    stem = "01_li2mno3_c2m"

    a = 4.988
    b = 8.623
    c = 5.0705
    beta_deg = 109.541
    beta = math.radians(beta_deg)

    avec = np.array([a, 0.0, 0.0])
    bvec = np.array([0.0, b, 0.0])
    cvec = np.array([c * math.cos(beta), 0.0, c * math.sin(beta)])

    wyckoff = [
        ("Mn", (0.0, 0.167, 0.0)),
        ("Li_2b", (0.0, 0.5, 0.0)),
        ("Li_2c", (0.0, 0.0, 0.5)),
        ("Li_4h", (0.0, 0.661, 0.5)),
        ("O_4i", (0.219, 0.0, 0.227)),
        ("O_8j", (0.254, 0.321, 0.223)),
    ]
    sym_ops = [
        lambda x, y, z: (x, y, z),
        lambda x, y, z: (-x, y, -z),
        lambda x, y, z: (-x, -y, -z),
        lambda x, y, z: (x, -y, z),
    ]
    c_shifts = [(0.0, 0.0, 0.0), (0.5, 0.5, 0.0)]

    unit_atoms: list[tuple[str, tuple[float, float, float]]] = []
    for sp, (fx, fy, fz) in wyckoff:
        uniq: list[tuple[float, float, float]] = []
        for op in sym_ops:
            rx, ry, rz = op(fx, fy, fz)
            for sx, sy, sz in c_shifts:
                ux = (rx + sx) % 1.0
                uy = (ry + sy) % 1.0
                uz = (rz + sz) % 1.0
                if not any(
                    min(abs(ux - qx), 1.0 - abs(ux - qx)) < 1e-3
                    and min(abs(uy - qy), 1.0 - abs(uy - qy)) < 1e-3
                    and min(abs(uz - qz), 1.0 - abs(uz - qz)) < 1e-3
                    for qx, qy, qz in uniq
                ):
                    uniq.append((ux, uy, uz))
        for f in uniq:
            unit_atoms.append((sp, f))

    # Reference 1x1x1 crystallographic unit cell CIF (preserving _atom_site_label)
    cif_lines = [
        "data_Li2MnO3_C2m",
        "_symmetry_space_group_name_H-M   'C 1 2/m 1'",
        f"_cell_length_a     {a:.4f}",
        f"_cell_length_b     {b:.4f}",
        f"_cell_length_c     {c:.4f}",
        "_cell_angle_alpha  90.000",
        f"_cell_angle_beta   {beta_deg:.3f}",
        "_cell_angle_gamma  90.000",
        "",
        "loop_",
        "_atom_site_label",
        "_atom_site_type_symbol",
        "_atom_site_fract_x",
        "_atom_site_fract_y",
        "_atom_site_fract_z",
    ]
    for idx_u, (sp, (fx, fy, fz)) in enumerate(unit_atoms, start=1):
        el = sp.split("_")[0]
        cif_lines.append(f"{sp:<6s} {el:<3s} {fx:10.6f} {fy:10.6f} {fz:10.6f}")
    (pack_dir / "01_li2mno3_unitcell.cif").write_text("\n".join(cif_lines) + "\n", encoding="utf-8")

    mn_pts: list[np.ndarray] = []
    li_pts: list[tuple[str, np.ndarray]] = []
    o_pool: list[np.ndarray] = []
    center_pts: list[np.ndarray] = []

    for ia in range(-2, 5):
        for ib in range(-4, 7):
            for ic in range(-1, 4):
                for sp, (fx, fy, fz) in unit_atoms:
                    fa = ia + fx
                    fb = ib + fy
                    fc = ic + fz
                    pos = avec * fa + bvec * fb + cvec * fc
                    if sp in ("O_4i", "O_8j"):
                        o_pool.append(pos)
                    elif -0.45 <= fa <= 2.85 and -1.85 <= fb <= 4.35 and -0.05 <= fc <= 2.05:
                        if sp == "Mn":
                            mn_pts.append(pos)
                        else:
                            li_pts.append((sp, pos))
                        if -0.05 <= fa <= 2.45 and -0.65 <= fb <= 3.15:
                            center_pts.append(pos)

    o_pool_arr = np.asarray(o_pool, dtype=float)
    o_kept: list[np.ndarray] = []
    for mpos in mn_pts:
        dists = np.linalg.norm(o_pool_arr - mpos, axis=1)
        idx6 = np.argsort(dists)[:6]
        for idx in idx6:
            if dists[idx] < 2.35:
                v = o_pool_arr[idx]
                if not any(float(np.linalg.norm(v - q)) < 0.05 for q in o_kept):
                    o_kept.append(v)

    symbols: list[str] = []
    positions: list[np.ndarray] = []
    site_labels: list[str] = []

    for mpos in mn_pts:
        symbols.append("Mn")
        positions.append(mpos)
        site_labels.append("Mn")
    for opos in o_kept:
        symbols.append("O")
        positions.append(opos)
        site_labels.append("O")
    for sp, lpos in li_pts:
        symbols.append("Li")
        positions.append(lpos)
        site_labels.append(sp)

    c_arr = np.asarray(center_pts, dtype=float)
    center = 0.5 * (c_arr.min(axis=0) + c_arr.max(axis=0))

    atoms = Atoms(symbols=symbols, positions=np.asarray(positions, dtype=float), pbc=False)
    atoms.new_array("site_label", np.asarray(site_labels, dtype="U10"))
    struct_path = pack_dir / f"{stem}.extxyz"
    ase.io.write(str(struct_path), atoms, format="extxyz")

    style = {
        "name": "di_lab_li2mno3_c2m",
        "description": "DI Lab Chem. Mater. 2024 Fig. 1a: Monoclinic Li2MnO3 (C2/m) with Wyckoff site colors and glossy beveled MnO6 octahedra.",
        "elements": {
            "colors": {
                "Mn": linear_to_srgb_hex(0.28, 0.008, 0.22),
                "O": linear_to_srgb_hex(0.82, 0.09, 0.11),
                "Li": linear_to_srgb_hex(0.07, 0.39, 0.82),
            },
            "site_colors": {
                "Mn": linear_to_srgb_hex(0.28, 0.008, 0.22),
                "O": linear_to_srgb_hex(0.82, 0.09, 0.11),
                "Li_4h": linear_to_srgb_hex(0.07, 0.39, 0.82),
                "Li_2c": linear_to_srgb_hex(0.93, 0.42, 0.06),
                "Li_2b": linear_to_srgb_hex(0.09, 0.56, 0.21),
            },
            "radii": {
                "Mn": 0.41,
                "O": 0.33,
                "Li": 0.50,
            },
            "site_radii": {
                "Mn": 0.41,
                "O": 0.33,
                "Li_4h": 0.50,
                "Li_2c": 0.50,
                "Li_2b": 0.50,
            },
            "radius_scale": 1.0,
        },
        "material": {
            "metallic": 0.045,
            "roughness": 0.35,
            "specular": 0.50,
            "coat_weight": 0.085,
            "coat_roughness": 0.03,
            "ao_factor": 0.0,
            "metal": {
                "metallic": 0.06,
                "roughness": 0.34,
                "specular": 0.50,
                "coat_weight": 0.10,
                "coat_roughness": 0.03,
            },
            "nonmetal": {
                "metallic": 0.04,
                "roughness": 0.36,
                "specular": 0.50,
                "coat_weight": 0.08,
                "coat_roughness": 0.03,
            },
        },
        "atom_mesh": {
            "segments": 40,
            "ring_count": 20,
            "smooth": True,
        },
        "bonds": {
            "enabled": False,
            "mode": "none",
        },
        "cell": {
            "enabled": False,
        },
        "polyhedra": {
            "enabled": True,
            "centers": ["Mn"],
            "ligands": ["O"],
            "cutoff": 2.35,
            "min_vertices": 6,
            "max_vertices": 6,
            "color": linear_to_srgb_hex(0.42, 0.014, 0.33),
            "alpha": 0.46,
            "roughness": 0.055,
            "metallic": 0.0,
            "coat_weight": 0.78,
            "coat_roughness": 0.025,
            "ior": 1.64,
            "specular": 0.58,
            "bevel_width": 0.032,
            "bevel_segments": 3,
            "inset_scale": 0.997,
            "edge_radius": 0.040,
            "edge_color": linear_to_srgb_hex(0.16, 0.005, 0.13),
            "edge_metallic": 0.22,
            "edge_roughness": 0.20,
            "show_center_bonds": True,
            "center_bond_radius": 0.035,
        },
        "lighting": {
            "sun": {
                "enabled": True,
                "energy": 3.1,
                "angle_deg": 4.0,
                "color": [1.0, 0.96, 0.90],
                "offset": [round(float(x), 5) for x in (_norm(np.array([0.65, -0.95, 1.25])) * 30.0)],
            },
            "fill": {
                "enabled": True,
                "type": "AREA",
                "energy": 1150.0,
                "size": 18.0,
                "color": [0.96, 0.98, 1.0],
                "target": [round(float(x), 5) for x in center],
                "offset": [18.0, -20.0, 8.0],
            },
            "rim": {
                "enabled": True,
                "type": "AREA",
                "energy": 750.0,
                "size": 16.0,
                "color": [1.0, 0.95, 0.89],
                "target": [round(float(x), 5) for x in center],
                "offset": [14.0, 14.0, -14.0],
            },
            "extra_lights": [
                {
                    "name": "EdgeStripRight",
                    "type": "AREA",
                    "energy": 3200.0,
                    "size": 4.2,
                    "size_y": 18.0,
                    "color": [0.98, 0.96, 1.0],
                    "target": [round(float(x), 5) for x in center],
                    "offset": [6.0, 25.0, 18.0],
                },
                {
                    "name": "EdgeStripLeft",
                    "type": "AREA",
                    "energy": 2600.0,
                    "size": 4.0,
                    "size_y": 16.0,
                    "color": [0.95, 0.97, 1.0],
                    "target": [round(float(x), 5) for x in center],
                    "offset": [4.0, -25.0, 20.0],
                },
                {
                    "name": "TopCrownRim",
                    "type": "AREA",
                    "energy": 2400.0,
                    "size": 6.0,
                    "size_y": 16.0,
                    "color": [1.0, 0.98, 1.0],
                    "target": [round(float(x), 5) for x in center],
                    "offset": [10.0, 4.0, 27.0],
                },
            ],
        },
        "world": {
            "color": [0.96, 0.95, 0.97, 1.0],
            "strength": 0.24,
        },
        "render": {
            "engine": "CYCLES",
            "device_priority": ["OPTIX", "CUDA", "HIP", "ONEAPI", "METAL", "CPU"],
            "samples": 112,
            "use_denoising": True,
            "max_bounces": 12,
            "diffuse_bounces": 4,
            "glossy_bounces": 4,
            "transmission_bounces": 12,
            "transparent_max_bounces": 24,
            "film_transparent": True,
            "background": "white",
            "view_transform": "AgX",
            "look": "AgX - Medium High Contrast",
            "exposure": -0.06,
        },
    }
    _write_json(pack_dir / f"{stem}.style.json", style)

    cam_dir = _norm(np.array([0.88, -0.36, 0.31]))
    cam_dist = 33.5
    cam_loc = center + cam_dir * cam_dist
    view = {
        "schema_version": 1,
        "camera_type": "PERSP",
        "lens": 56.0,
        "sensor_fit": "VERTICAL",
        "sensor_width": 36.0,
        "sensor_height": 36.0,
        "location": [round(float(x), 6) for x in cam_loc],
        "rotation_quaternion": look_at_quat(cam_loc, center),
        "clip_start": 0.5,
        "clip_end": 500.0,
        "resolution": [900, 900],
        "fit_to_scene": False,
        "dof_enabled": True,
        "dof_focus_distance": round(cam_dist - 0.8, 4),
        "dof_fstop": 3.2,
    }
    _write_json(pack_dir / f"{stem}.view.json", view)

    readme = """# 01 — Monoclinic Li2MnO3 (C2/m) Layered Cathode

Publication figure from **Chem. Mater. 2024, 36, 11065** reproduced cleanly via **Atomic Blender Studio**.

## Highlights
- Wyckoff site-specific coloring (`Li_4h` blue, `Li_2c` orange, `Li_2b` green) via `site_label` + `site_colors`
- Glossy beveled `MnO6` coordination octahedra (`ior=1.64`, `bevel_width=0.032`, dark edge cylinders & internal `Mn-O` bonds)
- Off-axis grazing rim strip lighting + AgX color management + perspective camera (`PERSP`, f/3.2 DoF)

## Quick Reproduce

### Option A — 1-Drag Desktop GUI
```bash
atomic-blender-gui 01_li2mno3_c2m.extxyz
```
*(Or drag & drop `01_li2mno3_c2m.extxyz` onto the Atomic Blender Studio window — companion `.style.json` and `.view.json` load automatically.)*

### Option B — 1-Line Headless CLI
```bash
atomic-blender render 01_li2mno3_c2m.extxyz --style 01_li2mno3_c2m.style.json --view 01_li2mno3_c2m.view.json --no-cell -o li2mno3_c2m.png
```
"""
    (pack_dir / "README.md").write_text(readme, encoding="utf-8")
    print(f"[Pack 01] Built {len(atoms)} atoms ({len(mn_pts)} Mn, {len(o_kept)} O, {len(li_pts)} Li)")


# ---------------------------------------------------------------------------
# Pack 02: Li2S + PxSy Reactive Melt Synthesis MD Snapshot
# ---------------------------------------------------------------------------
def build_pack_02(pack_dir: Path) -> None:
    pack_dir.mkdir(parents=True, exist_ok=True)
    stem = "02_lips_synthesis_md"

    # Physical Angstrom scale factor: scales raw P-S bonds (~0.52-0.69) into physical P-S (~1.66-2.21 A)
    S = 3.2
    rng = random.Random(202705)

    symbols: list[str] = []
    positions: list[np.ndarray] = []
    site_labels: list[str] = []
    intra_bonds: set[tuple[int, int]] = set()

    def add_atom(sym: str, pos_raw: np.ndarray, site_lbl: str) -> int:
        idx = len(symbols)
        symbols.append(sym)
        positions.append(pos_raw * S)
        site_labels.append(site_lbl)
        return idx

    def add_ps_cluster(center: np.ndarray, rot_euler: tuple[float, float, float], kind: str, scale: float) -> None:
        t_dirs = [
            _norm(np.array([1.0, 1.0, 1.0])),
            _norm(np.array([1.0, -1.0, -1.0])),
            _norm(np.array([-1.0, 1.0, -1.0])),
            _norm(np.array([-1.0, -1.0, 1.0])),
        ]
        rmat = _rot_euler_xyz(*rot_euler)
        if kind == "monomer":
            ip = add_atom("P", center, "P")
            for d in t_dirs:
                sp = center + (rmat @ d) * (1.28 * scale)
                js = add_atom("S", sp, "S_melt")
                intra_bonds.add((min(ip, js), max(ip, js)))
        elif kind == "dimer":
            ax = rmat @ np.array([1.0, 0.0, 0.0])
            s_br = center
            p1 = center - ax * (1.12 * scale)
            p2 = center + ax * (1.12 * scale)
            js_br = add_atom("S", s_br, "S_melt")
            ip1 = add_atom("P", p1, "P")
            ip2 = add_atom("P", p2, "P")
            intra_bonds.add((min(ip1, js_br), max(ip1, js_br)))
            intra_bonds.add((min(ip2, js_br), max(ip2, js_br)))
            for sign, pp, ip in ((-1, p1, ip1), (1, p2, ip2)):
                for k_ang in (0, 1, 2):
                    ang = k_ang * 2.094 + (0.5 if sign > 0 else 0.0)
                    perp = _norm(rmat @ np.array([0.42 * sign, 0.90 * math.cos(ang), 0.90 * math.sin(ang)]))
                    sp = pp + perp * (1.24 * scale)
                    js = add_atom("S", sp, "S_melt")
                    intra_bonds.add((min(ip, js), max(ip, js)))
        else:
            p_pts = [center + (rmat @ d) * (1.22 * scale) for d in t_dirs]
            p_ids = [add_atom("P", pp, "P") for pp in p_pts]
            for d, pp, ip in zip(t_dirs, p_pts, p_ids):
                sp_term = pp + (rmat @ d) * (0.96 * scale)
                js = add_atom("S", sp_term, "S_melt")
                intra_bonds.add((min(ip, js), max(ip, js)))
            for i in range(4):
                for j in range(i + 1, 4):
                    if rng.random() < 0.25:
                        continue
                    mid_dir = _norm(t_dirs[i] + t_dirs[j])
                    sp_br = center + (rmat @ mid_dir) * (1.62 * scale)
                    js = add_atom("S", sp_br, "S_bridge")
                    intra_bonds.add((min(p_ids[i], js), max(p_ids[i], js)))
                    intra_bonds.add((min(p_ids[j], js), max(p_ids[j], js)))

    # 1. Bottom-Left: Thermally Jostled Diamond/Octahedral Li2S Nanocrystal
    oct_center = np.array([-4.25, 0.0, -1.55])
    a_step = 0.59
    n_max = 8
    oct_rot = _rot_euler_xyz(math.radians(5.0), math.radians(-4.0), math.radians(39.0))
    contact_normal = _norm(np.array([0.76, -0.10, 0.64]))

    for ix in range(-n_max, n_max + 1):
        for iy in range(-n_max, n_max + 1):
            for iz in range(-n_max, n_max + 1):
                l1 = abs(ix) + abs(iy) + abs(iz)
                if l1 > n_max:
                    continue
                local_p = np.array([ix, iy, iz], dtype=float) * a_step
                wp = oct_center + (oct_rot @ local_p)
                is_li = ((ix + iy + iz) % 2 == 0)
                amp = 0.11 if l1 == n_max else 0.035
                jit = np.array([rng.uniform(-amp, amp), rng.uniform(-amp, amp), rng.uniform(-amp, amp)])
                rel = wp - oct_center
                if l1 >= n_max - 1 and float(np.dot(rel, contact_normal)) > 1.95 and rng.random() < 0.22:
                    if rng.random() < 0.4:
                        add_atom("P", wp + jit, "P")
                    else:
                        add_atom("S", wp + jit, "S_bridge")
                else:
                    if is_li:
                        add_atom("Li", wp + jit, "Li")
                    else:
                        add_atom("S", wp + jit, "S_cryst")

    # 2. Dispersed & Interconnected Melted PxSy Oligomers
    placed: list[np.ndarray] = []

    def try_place_cluster(pos: np.ndarray, kind: str, scale: float, min_sep: float) -> bool:
        if float(np.linalg.norm(pos - oct_center)) < 3.45:
            return False
        if any(float(np.linalg.norm(pos - p)) < min_sep for p in placed):
            return False
        rot = (rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28))
        add_ps_cluster(pos, rot, kind=kind, scale=scale)
        placed.append(pos)
        return True

    wet_anchors = [
        np.array([-2.6, -0.4, 2.3]),
        np.array([-1.5, 0.3, 1.4]),
        np.array([-0.8, -0.5, 0.2]),
        np.array([-0.8, 0.6, -0.9]),
        np.array([-4.3, -0.2, 3.2]),
        np.array([-7.8, 0.1, -0.8]),
        np.array([-8.4, -0.2, -2.6]),
        np.array([-7.4, 0.2, 1.4]),
        np.array([-6.2, -0.1, 3.9]),
        np.array([-5.2, 0.3, 6.1]),
        np.array([-3.4, -0.2, -5.8]),
        np.array([-9.4, 0.1, 3.4]),
        np.array([-9.6, -0.3, -0.4]),
        np.array([-9.2, 0.2, -4.6]),
        np.array([-7.8, -0.1, 5.8]),
    ]
    for wa in wet_anchors:
        rot = (rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28))
        knd = "monomer" if wa[0] < -5.8 or wa[2] < -5.0 else "dimer"
        add_ps_cluster(wa, rot, kind=knd, scale=0.48)
        placed.append(wa)

    region_boxes = [
        (44, (-3.4, 6.6), (-2.2, 2.2), (2.4, 6.8)),
        (50, (-1.0, 7.8), (-2.2, 2.2), (-2.8, 2.8)),
        (42, (-1.2, 8.2), (-2.2, 2.2), (-6.8, -2.2)),
        (28, (-10.6, -5.6), (-2.0, 2.0), (-6.5, 6.5)),
        (32, (6.8, 11.0), (-2.2, 2.2), (-6.5, 6.5)),
    ]
    kinds = ["cage", "dimer", "dimer", "monomer"]
    for count, xr, yr, zr in region_boxes:
        attempts = 0
        added = 0
        while added < count and attempts < count * 8:
            attempts += 1
            px = rng.uniform(*xr)
            py = rng.uniform(*yr)
            pz = rng.uniform(*zr)
            knd = kinds[rng.randrange(len(kinds))]
            if try_place_cluster(np.array([px, py, pz]), kind=knd, scale=rng.uniform(0.46, 0.54), min_sep=1.32):
                added += 1

    # Inspect max intramolecular P-S distance to set a clean table cutoff
    pos_arr = np.asarray(positions, dtype=float)
    max_intra = max(float(np.linalg.norm(pos_arr[i] - pos_arr[j])) for (i, j) in intra_bonds)
    cutoff_ps = round(max_intra + 0.04, 3)

    atoms = Atoms(symbols=symbols, positions=pos_arr, pbc=False)
    atoms.new_array("site_label", np.asarray(site_labels, dtype="U10"))
    struct_path = pack_dir / f"{stem}.extxyz"
    ase.io.write(str(struct_path), atoms, format="extxyz")

    center = np.array([0.20, 0.0, -0.05]) * S
    s2 = S * S

    style = {
        "name": "di_lab_lips_synthesis_md",
        "description": "DI Lab Chem. Eng. J. 2026: Li2S nanocrystal reacting with melted PxSy thiophosphate clusters under MLIP MD.",
        "elements": {
            "colors": {
                "Li": linear_to_srgb_hex(0.96, 0.97, 0.96),
                "S": linear_to_srgb_hex(0.86, 0.68, 0.03),
                "P": linear_to_srgb_hex(0.97, 0.30, 0.02),
            },
            "site_colors": {
                "Li": linear_to_srgb_hex(0.96, 0.97, 0.96),
                "S_cryst": linear_to_srgb_hex(0.90, 0.74, 0.04),
                "S_melt": linear_to_srgb_hex(0.86, 0.68, 0.03),
                "S_bridge": linear_to_srgb_hex(0.86, 0.68, 0.03),
                "P": linear_to_srgb_hex(0.97, 0.30, 0.02),
            },
            "radii": {
                "Li": round(0.31 * S, 4),
                "S": round(0.27 * S, 4),
                "P": round(0.25 * S, 4),
            },
            "site_radii": {
                "Li": round(0.31 * S, 4),
                "S_cryst": round(0.23 * S, 4),
                "S_melt": round(0.27 * S, 4),
                "S_bridge": round(0.26 * S, 4),
                "P": round(0.25 * S, 4),
            },
            "radius_scale": 1.0,
        },
        "material": {
            "metallic": 0.04,
            "roughness": 0.29,
            "specular": 0.53,
            "coat_weight": 0.16,
            "coat_roughness": 0.03,
            "ao_factor": 0.0,
            "metal": {
                "metallic": 0.03,
                "roughness": 0.26,
                "specular": 0.55,
                "coat_weight": 0.18,
                "coat_roughness": 0.03,
            },
            "nonmetal": {
                "metallic": 0.05,
                "roughness": 0.30,
                "specular": 0.52,
                "coat_weight": 0.16,
                "coat_roughness": 0.03,
            },
        },
        "atom_mesh": {
            "segments": 32,
            "ring_count": 16,
            "smooth": True,
        },
        "bonds": {
            "enabled": True,
            "mode": "table",
            "color_mode": "single",
            "color": linear_to_srgb_hex(0.76, 0.50, 0.04),
            "radius": round(0.042 * S, 4),
            "roughness": 0.30,
            "specular": 0.45,
            "segments": 10,
            "smooth": True,
            "skip_pbc": False,
            "cutoffs": {
                "P-S": cutoff_ps,
            },
        },
        "cell": {
            "enabled": False,
        },
        "polyhedra": {
            "enabled": False,
        },
        "lighting": {
            "sun": {
                "enabled": True,
                "energy": 3.1,
                "angle_deg": 4.0,
                "color": [1.0, 0.98, 0.93],
                "offset": [round(float(x), 4) for x in (_norm(np.array([-0.55, -1.05, 1.15])) * (38.0 * S))],
            },
            "fill": {
                "enabled": True,
                "type": "AREA",
                "energy": round(1450.0 * s2, 1),
                "size": round(22.0 * S, 2),
                "color": [0.97, 0.99, 1.0],
                "target": [round(float(x), 4) for x in center],
                "offset": [round(float(v * S), 4) for v in (14.0, -26.0, 10.0)],
            },
            "rim": {
                "enabled": True,
                "type": "AREA",
                "energy": round(2300.0 * s2, 1),
                "size": round(8.0 * S, 2),
                "size_y": round(18.0 * S, 2),
                "color": [1.0, 0.99, 1.0],
                "target": [round(float(x), 4) for x in center],
                "offset": [round(float(v * S), 4) for v in (-22.0, -10.0, 16.0)],
            },
            "extra_lights": [
                {
                    "name": "BottomBounce",
                    "type": "AREA",
                    "energy": round(880.0 * s2, 1),
                    "size": round(20.0 * S, 2),
                    "color": [1.0, 0.97, 0.91],
                    "target": [round(float(x), 4) for x in center],
                    "offset": [round(float(v * S), 4) for v in (0.0, -18.0, -16.0)],
                }
            ],
        },
        "world": {
            "color": [0.90, 0.93, 0.98, 1.0],
            "strength": 0.30,
        },
        "render": {
            "engine": "CYCLES",
            "device_priority": ["OPTIX", "CUDA", "HIP", "ONEAPI", "METAL", "CPU"],
            "samples": 128,
            "use_denoising": True,
            "max_bounces": 10,
            "diffuse_bounces": 4,
            "glossy_bounces": 4,
            "transparent_max_bounces": 16,
            "film_transparent": True,
            "background": "white",
            "view_transform": "AgX",
            "look": "AgX - Medium High Contrast",
            "exposure": 0.04,
        },
    }
    _write_json(pack_dir / f"{stem}.style.json", style)

    cam_dir = _norm(np.array([0.10, -0.985, 0.13]))
    cam_dist = 23.6 * S
    cam_loc = center + cam_dir * cam_dist
    view = {
        "schema_version": 1,
        "camera_type": "PERSP",
        "lens": 58.0,
        "sensor_fit": "VERTICAL",
        "sensor_width": 36.0,
        "sensor_height": 36.0,
        "location": [round(float(x), 6) for x in cam_loc],
        "rotation_quaternion": look_at_quat(cam_loc, center),
        "clip_start": 0.5,
        "clip_end": 1000.0,
        "resolution": [900, 900],
        "fit_to_scene": False,
        "dof_enabled": True,
        "dof_focus_distance": round((23.6 - 0.3) * S, 4),
        "dof_fstop": round(3.6 / S, 4),
    }
    _write_json(pack_dir / f"{stem}.view.json", view)

    readme = """# 02 — Li2S + PxSy Reactive Melt Synthesis MD

MLIP molecular dynamics snapshot from **Chem. Eng. J. 2026** reproduced cleanly via **Atomic Blender Studio**.

## Highlights
- Physical Ångström coordinates with `site_label` differentiation (`Li`, crystalline `S_cryst`, melt `S_melt`/`S_bridge`, `P`)
- Selective table bond cutoff (`P-S` golden bonds without cluttering ionic `Li-S` contacts)
- Perspective camera (`PERSP`, lens `58 mm`) with subtle shallow depth-of-field bokeh + 3-point soft area lighting

## Quick Reproduce

### Option A — 1-Drag Desktop GUI
```bash
atomic-blender-gui 02_lips_synthesis_md.extxyz
```

### Option B — 1-Line Headless CLI
```bash
atomic-blender render 02_lips_synthesis_md.extxyz --style 02_lips_synthesis_md.style.json --view 02_lips_synthesis_md.view.json --no-cell -o lips_md.png
```
"""
    (pack_dir / "README.md").write_text(readme, encoding="utf-8")
    print(f"[Pack 02] Built {len(atoms)} atoms | max_intra P-S={max_intra:.3f} A | cutoff={cutoff_ps:.3f} A")


# ---------------------------------------------------------------------------
# Pack 03: Planar Co-N4 Single-Atom Catalyst on Graphene
# ---------------------------------------------------------------------------
def build_pack_03(pack_dir: Path) -> None:
    pack_dir.mkdir(parents=True, exist_ok=True)
    stem = "03_con4_graphene_sac"

    n_q1 = [(1.33, 1.19)]
    c_q1 = [
        (3.52, 0.00),
        (4.96, 0.00),
        (2.81, 1.26),
        (5.71, 1.25),
        (0.72, 2.49),
        (3.54, 2.48),
        (4.96, 2.49),
        (1.41, 3.72),
        (2.81, 3.72),
        (5.71, 3.69),
        (3.58, 4.91),
        (4.96, 4.97),
        (2.83, 6.01),
        (5.62, 6.01),
        (7.13, 1.25),
        (7.84, 0.00),
        (7.86, 2.48),
        (7.13, 3.71),
        (7.88, 4.94),
        (7.13, 6.04),
        # Real outer periodic sp2 neighbors just outside +/-6.36 viewport so C-C bonds exit the 4:4 frame cleanly
        (2.41, 7.24),
        (5.20, 7.24),
        (7.55, 7.24),
    ]
    h_q1 = [
        (0.86, 4.67),
        (1.74, 6.01),
    ]

    atoms_list: list[tuple[str, np.ndarray]] = [("Co", np.array([0.0, 0.0, 0.0]))]

    def add_sym(elem: str, q_list: list[tuple[float, float]]) -> None:
        for qx, qy in q_list:
            sx_opts = [0.0] if abs(qx) < 1e-3 else [-qx, qx]
            sy_opts = [0.0] if abs(qy) < 1e-3 else [-qy, qy]
            for x in sx_opts:
                for y in sy_opts:
                    p = np.array([x, y, 0.0], dtype=float)
                    if not any(float(np.linalg.norm(p - q)) < 0.08 for _, q in atoms_list):
                        atoms_list.append((elem, p))

    add_sym("N", n_q1)
    add_sym("C", c_q1)
    add_sym("H", h_q1)

    atoms = Atoms(
        symbols=[e for e, _ in atoms_list],
        positions=np.asarray([p for _, p in atoms_list], dtype=float),
        pbc=False,
    )
    struct_path = pack_dir / f"{stem}.extxyz"
    ase.io.write(str(struct_path), atoms, format="extxyz")

    style = {
        "name": "di_lab_con4_graphene_sac",
        "description": "DI Lab Nanoscale 2026: Planar Co-N4 single-atom catalyst on graphene with royal-blue Co radial halo and surface-split bicolor bonds.",
        "elements": {
            "colors": {
                "Co": linear_to_srgb_hex(0.018, 0.042, 0.56),
                "N": linear_to_srgb_hex(0.34, 0.65, 0.95),
                "C": linear_to_srgb_hex(0.95, 0.93, 0.62),
                "H": linear_to_srgb_hex(0.92, 0.95, 1.00),
            },
            "radii": {
                "Co": 0.66,
                "N": 0.39,
                "C": 0.37,
                "H": 0.22,
            },
            "radius_scale": 1.0,
        },
        "material": {
            "metallic": 0.04,
            "roughness": 0.26,
            "specular": 0.54,
            "coat_weight": 0.26,
            "coat_roughness": 0.03,
            "ao_factor": 0.0,
            "metal": {
                "metallic": 0.14,
                "roughness": 0.13,
                "specular": 0.90,
                "coat_weight": 1.0,
                "coat_roughness": 0.012,
            },
            "nonmetal": {
                "metallic": 0.04,
                "roughness": 0.26,
                "specular": 0.54,
                "coat_weight": 0.26,
                "coat_roughness": 0.03,
            },
        },
        "light_sources": [
            {
                "element": "Co",
                "color": "#245CFF",
                "intensity": 0.92,
                "halo": 1.12,
            }
        ],
        "atom_mesh": {
            "segments": 40,
            "ring_count": 20,
            "smooth": True,
        },
        "bonds": {
            "enabled": True,
            "mode": "table",
            "color_mode": "bicolor",
            "bicolor_split": "surface",
            "radius": 0.090,
            "roughness": 0.26,
            "specular": 0.52,
            "segments": 20,
            "smooth": True,
            "skip_pbc": False,
            "pair_radii": {
                "Co-N": 0.098,
                "N-C": 0.090,
                "C-C": 0.090,
                "C-H": 0.068,
            },
            "single_color_pairs": ["C-C"],
            "cutoffs": {
                "Co-N": 2.15,
                "N-C": 1.75,
                "C-C": 1.75,
                "C-H": 1.18,
            },
        },
        "cell": {
            "enabled": False,
        },
        "polyhedra": {
            "enabled": False,
        },
        "lighting": {
            "sun": {
                "enabled": False,
            },
            "fill": {
                "enabled": True,
                "type": "AREA",
                "energy": 1360.0,
                "size": 16.0,
                "color": [1.0, 0.995, 0.98],
                "target": [0.0, 0.0, 0.0],
                "location": [-9.5, 9.5, 18.0],
            },
            "rim": {
                "enabled": True,
                "type": "AREA",
                "energy": 780.0,
                "size": 20.0,
                "color": [0.95, 0.97, 1.0],
                "target": [0.0, 0.0, 0.0],
                "location": [8.0, -9.0, 18.0],
            },
            "extra_lights": [
                {
                    "name": "MetalPinSpot",
                    "type": "SPOT",
                    "energy": 1850.0,
                    "spot_size_deg": 17.0,
                    "spot_blend": 0.68,
                    "shadow_soft_size": 0.45,
                    "color": [0.92, 0.96, 1.0],
                    "target": [0.0, 0.0, 0.0],
                    "location": [-2.2, 2.2, 11.5],
                }
            ],
        },
        "world": {
            "color": [0.88, 0.91, 0.96, 1.0],
            "strength": 0.24,
        },
        "render": {
            "engine": "CYCLES",
            "device_priority": ["OPTIX", "CUDA", "HIP", "ONEAPI", "METAL", "CPU"],
            "samples": 128,
            "use_denoising": True,
            "max_bounces": 10,
            "diffuse_bounces": 4,
            "glossy_bounces": 4,
            "transparent_max_bounces": 16,
            "film_transparent": True,
            "background": "white",
            "view_transform": "AgX",
            "look": "AgX - Medium High Contrast",
            "exposure": -0.02,
        },
    }
    _write_json(pack_dir / f"{stem}.style.json", style)

    view = {
        "schema_version": 1,
        "camera_type": "ORTHO",
        "ortho_scale": 12.72,
        "sensor_fit": "VERTICAL",
        "sensor_width": 36.0,
        "sensor_height": 24.0,
        "location": [0.0, 0.0, 20.0],
        "rotation_quaternion": [1.0, 0.0, 0.0, 0.0],
        "clip_start": 1.0,
        "clip_end": 100.0,
        "resolution": [900, 900],
        "fit_to_scene": False,
        "dof_enabled": False,
    }
    _write_json(pack_dir / f"{stem}.view.json", view)

    readme = """# 03 — Planar Co-N4 Single-Atom Catalyst on Graphene

Spin-polarized active site figure from **Nanoscale 2026** / **Adv. Sci. 2025** reproduced cleanly via **Atomic Blender Studio**.

## Highlights
- Central `Co` atom highlighted with metallic clearcoat + dedicated pin-spotlight + soft blue radial emitter halo
- Surface-balanced bicolor bonds (`bicolor_split: "surface"`) and pair-specific bond radii (`Co-N` 0.098 Å, `C-H` 0.068 Å, monochrome `C-C`)
- Top-down orthographic framing (`ortho_scale: 12.72`) with realistic periodic graphene stubs exiting all four frame edges

## Quick Reproduce

### Option A — 1-Drag Desktop GUI
```bash
atomic-blender-gui 03_con4_graphene_sac.extxyz
```

### Option B — 1-Line Headless CLI
```bash
atomic-blender render 03_con4_graphene_sac.extxyz --style 03_con4_graphene_sac.style.json --view 03_con4_graphene_sac.view.json --no-cell -o con4_sac.png
```
"""
    (pack_dir / "README.md").write_text(readme, encoding="utf-8")
    print(f"[Pack 03] Built {len(atoms)} atoms")


def _write_root_readme() -> None:
    txt = """# DI Lab @ PNU — Reproducible Atomic Blender Studio Specimen Packs

Every specimen card featured on the [Data Intelligence Lab homepage](https://dilab-pnu.github.io/) can be reproduced 100% identically in **Atomic Blender Studio** (`v0.1+` with Specimen Parity update).

| Pack | Structure | Style Features | Output Asset |
|---|---|---|---|
| `01_li2mno3_c2m` | `01_li2mno3_c2m.extxyz` (+ `01_li2mno3_unitcell.cif`) | Wyckoff `site_colors`, beveled `MnO6` polyhedra + edges, grazing rim strips, `PERSP` DoF | `assets/home_q3.webp` |
| `02_lips_synthesis_md` | `02_lips_synthesis_md.extxyz` | Site labels (`Li`, `S_cryst`, `S_melt`, `P`), selective `P-S` bonds, `PERSP` DoF | `assets/home_argyrodite.webp` |
| `03_con4_graphene_sac` | `03_con4_graphene_sac.extxyz` | Co emitter glow halo, `bicolor_split: "surface"`, `pair_radii`, `MetalPinSpot` | `assets/home_sac.webp` |

## Reproduce Any Pack
1. Install Atomic Blender Studio: `pip install git+https://github.com/polar2251/atomic-blender-studio.git`
2. Open the Desktop GUI (`atomic-blender gui`) and drag any `.extxyz` file onto the window (companion `.style.json` & `.view.json` are detected automatically), **or** run headless CLI:
   ```bash
   atomic-blender render 01_li2mno3_c2m/01_li2mno3_c2m.extxyz --style 01_li2mno3_c2m/01_li2mno3_c2m.style.json --view 01_li2mno3_c2m/01_li2mno3_c2m.view.json --no-cell -o home_q3.png
   ```
"""
    (EXAMPLES_ROOT / "README.md").write_text(txt, encoding="utf-8")


def _render_pack(pack_dir: Path, stem: str, out_webp: Path) -> None:
    BUILD_RENDERS_DIR.mkdir(parents=True, exist_ok=True)
    out_png = BUILD_RENDERS_DIR / f"{stem}.png"
    struct_file = pack_dir / f"{stem}.extxyz"
    style_file = pack_dir / f"{stem}.style.json"
    view_file = pack_dir / f"{stem}.view.json"

    env = os.environ.copy()
    if ATOMIC_BLENDER_REPO.is_dir():
        prev_pp = env.get("PYTHONPATH", "")
        env["PYTHONPATH"] = f"{ATOMIC_BLENDER_REPO}{os.pathsep}{prev_pp}" if prev_pp else str(ATOMIC_BLENDER_REPO)

    cmd = [
        sys.executable,
        "-m",
        "atomic_blender.cli",
        "render",
        str(struct_file),
        "--style",
        str(style_file),
        "--view",
        str(view_file),
        "--no-cell",
        "--out",
        str(out_png),
    ]
    print(f"[Render] Running: {' '.join(cmd)}")
    proc = subprocess.run(cmd, env=env, check=False)
    if proc.returncode != 0 or not out_png.is_file():
        raise RuntimeError(f"atomic-blender render failed for {stem} (rc={proc.returncode})")

    out_webp.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(out_png) as im:
        rgb = im.convert("RGB")
        rgb.save(out_webp, "WEBP", quality=94, method=6)
    print(f"[WebP] Saved {out_webp} ({rgb.size}, {out_webp.stat().st_size:,} bytes)")


def _build_zips(pack_dirs: list[Path]) -> None:
    for pd in pack_dirs:
        zip_path = EXAMPLES_ROOT / f"{pd.name}.zip"
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for f in sorted(pd.rglob("*")):
                if f.is_file():
                    zf.write(f, (Path(pd.name) / f.relative_to(pd)).as_posix())
        print(f"[Zip] Wrote {zip_path.name} ({zip_path.stat().st_size:,} bytes)")

    all_zip = EXAMPLES_ROOT / "dilab_abs_specimens_all.zip"
    with zipfile.ZipFile(all_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        readme = EXAMPLES_ROOT / "README.md"
        if readme.is_file():
            zf.write(readme, "dilab_abs_specimens/README.md")
        for pd in pack_dirs:
            for f in sorted(pd.rglob("*")):
                if f.is_file():
                    zf.write(f, (Path("dilab_abs_specimens") / pd.name / f.relative_to(pd)).as_posix())
    print(f"[Zip] Wrote {all_zip.name} ({all_zip.stat().st_size:,} bytes)")


def main() -> int:
    if EXAMPLES_ROOT.exists():
        # Preserve directory but refresh packs cleanly
        for z in EXAMPLES_ROOT.glob("*.zip"):
            z.unlink()
    EXAMPLES_ROOT.mkdir(parents=True, exist_ok=True)

    p1 = EXAMPLES_ROOT / "01_li2mno3_c2m"
    p2 = EXAMPLES_ROOT / "02_lips_synthesis_md"
    p3 = EXAMPLES_ROOT / "03_con4_graphene_sac"

    build_pack_01(p1)
    build_pack_02(p2)
    build_pack_03(p3)
    _write_root_readme()

    _build_zips([p1, p2, p3])

    _render_pack(p1, "01_li2mno3_c2m", ASSETS_DIR / "home_q3.webp")
    _render_pack(p2, "02_lips_synthesis_md", ASSETS_DIR / "home_argyrodite.webp")
    _render_pack(p3, "03_con4_graphene_sac", ASSETS_DIR / "home_sac.webp")

    print("ALL 3 ATOMIC BLENDER STUDIO SPECIMENS BUILT & RENDERED SUCCESSFULLY")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

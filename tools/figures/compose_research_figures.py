import os
import math
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
RENDERS_DIR = str(REPO_ROOT / "tools" / "_build" / "renders")
ASSETS_DIR = str(REPO_ROOT / "assets")

NAVY = "#0b1320"
SLATE = "#3e4c63"
MUTED = "#64748b"
COBALT = "#005bac"
SKY = "#0284c7"
VIOLET = "#6d28d9"
TEAL = "#0d9488"
AMBER = "#d97706"
CRIMSON = "#dc2626"
BORDER = "#dbe3ee"
PANEL_BG = "#f8fafc"

FONT_SANS = [
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\malgun.ttf",
    r"C:\Windows\Fonts\arial.ttf",
]
FONT_BOLD = [
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\malgunbd.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
]
FONT_MONO = [
    r"C:\Windows\Fonts\consola.ttf",
    r"C:\Windows\Fonts\cour.ttf",
]


def load_font(candidates, size):
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def setup_mpl():
    plt.rcParams.update({
        "font.family": "sans-serif",
        "font.sans-serif": ["Segoe UI", "Arial", "DejaVu Sans"],
        "mathtext.fontset": "dejavusans",
        "axes.edgecolor": "#cbd5e1",
        "axes.linewidth": 1.0,
        "xtick.color": SLATE,
        "ytick.color": SLATE,
        "text.color": NAVY,
        "figure.facecolor": "#ffffff",
        "axes.facecolor": "#ffffff",
    })


def paste_fit(canvas, png_path, box, pad=10):
    im = Image.open(png_path).convert("RGBA")
    # Crop tight around non-transparent pixels
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    x0, y0, x1, y1 = box
    bw = max(1, (x1 - x0) - pad * 2)
    bh = max(1, (y1 - y0) - pad * 2)
    scale = min(bw / im.width, bh / im.height)
    nw, nh = max(1, int(round(im.width * scale))), max(1, int(round(im.height * scale)))
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    px = x0 + (x1 - x0 - nw) // 2
    py = y0 + (y1 - y0 - nh) // 2
    canvas.alpha_composite(im, (px, py))


def save_webp(img, fname):
    out_path = os.path.join(ASSETS_DIR, fname)
    rgb = Image.new("RGB", img.size, (255, 255, 255))
    if img.mode == "RGBA":
        rgb.paste(img, mask=img.split()[3])
    else:
        rgb.paste(img)
    rgb.save(out_path, format="WEBP", quality=92, method=6)
    print("Saved:", out_path, rgb.size, f"{os.path.getsize(out_path)/1024:.1f} KB")


def draw_rounded(draw, xy, radius=14, fill="#ffffff", outline="#dbe3ee", width=2):
    draw.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def build_research_p1():
    """Area 01: Holistic RAG -> Knowledge Graph -> MLIP Screening (JKAAI 2026)."""
    setup_mpl()
    W, H = 1600, 1000
    canvas = Image.new("RGBA", (W, H), (255, 255, 255, 255))
    draw = ImageDraw.Draw(canvas)

    f_eyebrow = load_font(FONT_MONO, 19)
    f_title = load_font(FONT_BOLD, 30)
    f_card_h = load_font(FONT_BOLD, 22)
    f_sub = load_font(FONT_SANS, 18)
    f_mono = load_font(FONT_MONO, 16)
    f_mono_b = load_font(FONT_MONO, 18)

    # Top title strip
    draw.text((44, 28), "DATA-CENTRIC DISCOVERY WORKFLOW · RAG + KNOWLEDGE GRAPH + MLIP", font=f_eyebrow, fill=COBALT)
    draw.text((44, 56), "Full-Cycle Literature Mining to Solid-State Electrolyte Validation", font=f_title, fill=NAVY)
    draw.line((44, 102, W - 44, 102), fill=BORDER, width=2)

    # Three architectural panel boxes
    p1 = (44, 126, 488, 944)
    p2 = (526, 126, 1034, 944)
    p3 = (1072, 126, 1556, 944)
    for box, idx_lbl, head_lbl in [
        (p1, "STAGE 01", "LLM-RAG Data Extraction"),
        (p2, "STAGE 02", "Materials Knowledge Graph"),
        (p3, "STAGE 03", "MLIP Arrhenius Screening"),
    ]:
        draw_rounded(draw, box, radius=16, fill="#ffffff", outline=BORDER, width=2)
        draw.text((box[0] + 24, box[1] + 20), idx_lbl, font=f_eyebrow, fill=SKY)
        draw.text((box[0] + 24, box[1] + 46), head_lbl, font=f_card_h, fill=NAVY)
        draw.line((box[0] + 24, box[1] + 82, box[2] - 24, box[1] + 82), fill=BORDER, width=1)

    # Arrows between panels
    for ax in (494, 1040):
        ym = 535
        draw.line((ax, ym, ax + 24, ym), fill=COBALT, width=3)
        draw.polygon([(ax + 26, ym), (ax + 15, ym - 7), (ax + 15, ym + 7)], fill=COBALT)

    # --- Panel 1 content: Literature funnel + JSON record + Extraction Fidelity ---
    y = 228
    funnel = [
        ("125 Articles", "Multi-path literature corpus", "#eff6ff", "#bfdbfe"),
        ("56 Curated Papers", "Sulfide electrolyte quality filter", "#f0f9ff", "#bae6fd"),
        ("146 Structured Records", "LangChain + Gemini RAG parser", "#eef2ff", "#c7d2fe"),
        ("46 KG Entries", "Composition · Space group · σ_RT", "#ecfdf5", "#a7f3d0"),
    ]
    for title_t, desc_t, bg_c, bd_c in funnel:
        draw_rounded(draw, (70, y, 462, y + 66), radius=10, fill=bg_c, outline=bd_c, width=2)
        draw.text((88, y + 10), title_t, font=load_font(FONT_BOLD, 19), fill=NAVY)
        draw.text((88, y + 36), desc_t, font=load_font(FONT_SANS, 16), fill=SLATE)
        y += 82

    # Structured JSON record preview
    draw_rounded(draw, (70, 566, 462, 770), radius=10, fill="#0b1320", outline="#1e293b", width=1)
    draw.text((88, 582), "// Grounded JSON Schema", font=load_font(FONT_MONO, 15), fill="#38bdf8")
    json_lines = [
        '{',
        '  "composition": "Li6.5P0.5Ge0.5S5Cl",',
        '  "space_group": "F-43m (No. 216)",',
        '  "ea_ev": 0.20,',
        '  "sigma_300K": "14.0 mS/cm",',
        '  "source": "KG -> LLM -> MLIP"',
        '}',
    ]
    jy = 608
    for ln in json_lines:
        draw.text((88, jy), ln, font=load_font(FONT_MONO, 15), fill="#e2e8f0")
        jy += 22

    # Accuracy metrics footer
    draw_rounded(draw, (70, 792, 462, 916), radius=10, fill=PANEL_BG, outline=BORDER, width=1)
    draw.text((88, 808), "EXTRACTION BENCHMARK (LLM-AS-JUDGE)", font=load_font(FONT_MONO, 14), fill=MUTED)
    for mx, val, lbl in [
        (90, "0.942", "Overall"),
        (215, "0.918", "Rule Pass"),
        (345, "0.957", "Faithful"),
    ]:
        draw.text((mx, 836), val, font=load_font(FONT_BOLD, 28), fill=COBALT)
        draw.text((mx, 874), lbl, font=load_font(FONT_SANS, 16), fill=SLATE)

    # --- Panel 2: High-DPI Matplotlib Knowledge Graph Network (Fig. 4b-c of Paper #88) ---
    fig, ax = plt.subplots(figsize=(4.8, 6.8), dpi=180)
    ax.set_xlim(-1.48, 1.48)
    ax.set_ylim(-2.06, 2.02)
    ax.set_aspect("equal")
    ax.axis("off")

    nodes = {
        "Li": (0.0, 0.16, 0.25, "#eab308", "Element"),
        "S": (-0.54, 0.56, 0.20, "#eab308", "Element"),
        "P": (0.54, 0.54, 0.20, "#eab308", "Element"),
        "Ge": (0.86, -0.06, 0.185, "#eab308", "Element"),
        "Si": (-0.86, -0.06, 0.185, "#eab308", "Element"),
        "Cl": (0.0, -0.46, 0.19, "#eab308", "Element"),

        "Li10GeP2S12": (0.56, 1.14, 0.0, "#f97316", "Material"),
        "Li6PS5Cl": (-0.58, -1.08, 0.0, "#f97316", "Material"),
        "Li11Si2PS12": (-0.60, 1.14, 0.0, "#2563eb", "Candidate"),
        "Li6.5P0.5Ge0.5S5Cl": (0.56, -1.08, 0.0, "#0284c7", "Candidate"),

        "12.7 mS/cm": (-0.78, 1.64, 0.0, "#0ea5e9", "Perf"),
        "19.0 mS/cm": (0.76, 1.64, 0.0, "#0ea5e9", "Perf"),
        "0.34 mS/cm": (-0.76, -1.56, 0.0, "#64748b", "Perf"),
        "14.0 mS/cm": (0.76, -1.56, 0.0, "#0d9488", "Perf"),
    }
    edges = [
        ("Li", "Li10GeP2S12"), ("P", "Li10GeP2S12"), ("S", "Li10GeP2S12"), ("Ge", "Li10GeP2S12"),
        ("Li", "Li11Si2PS12"), ("P", "Li11Si2PS12"), ("S", "Li11Si2PS12"), ("Si", "Li11Si2PS12"),
        ("Li", "Li6PS5Cl"), ("P", "Li6PS5Cl"), ("S", "Li6PS5Cl"), ("Cl", "Li6PS5Cl"),
        ("Li", "Li6.5P0.5Ge0.5S5Cl"), ("P", "Li6.5P0.5Ge0.5S5Cl"), ("S", "Li6.5P0.5Ge0.5S5Cl"),
        ("Ge", "Li6.5P0.5Ge0.5S5Cl"), ("Cl", "Li6.5P0.5Ge0.5S5Cl"),
        ("Li11Si2PS12", "12.7 mS/cm"), ("Li10GeP2S12", "19.0 mS/cm"),
        ("Li6PS5Cl", "0.34 mS/cm"), ("Li6.5P0.5Ge0.5S5Cl", "14.0 mS/cm"),
    ]
    for u, v in edges:
        x1, y1 = nodes[u][0], nodes[u][1]
        x2, y2 = nodes[v][0], nodes[v][1]
        is_cand = nodes[u][4] == "Candidate" or nodes[v][4] == "Candidate"
        ax.plot([x1, x2], [y1, y2], color="#0284c7" if is_cand else "#cbd5e1",
                lw=1.7 if is_cand else 1.2, alpha=0.85 if is_cand else 0.78, zorder=1)

    for name, (x, y_n, r, col, kind) in nodes.items():
        if kind == "Element":
            circ = plt.Circle((x, y_n), r, facecolor=col, edgecolor="#ffffff", lw=2.2, zorder=3)
            ax.add_patch(circ)
            ax.text(x, y_n, name, ha="center", va="center", fontsize=10.5, fontweight="bold", color="#1e293b", zorder=4)
        else:
            pad = 0.42 if kind in ("Material", "Candidate") else 0.34
            fs = 8.4 if len(name) > 14 else 9.0
            ax.text(
                x, y_n, name, ha="center", va="center", fontsize=fs, fontweight="bold", color="#ffffff", zorder=4,
                bbox=dict(boxstyle=f"round,pad={pad}", facecolor=col, edgecolor="#ffffff", lw=1.6)
            )

    # Bottom schema legend inside plot
    ax.scatter([-1.08, -0.34, 0.38], [-1.90, -1.90, -1.90], s=95, c=["#eab308", "#f97316", "#0284c7"])
    ax.text(-0.94, -1.90, "Element", va="center", fontsize=8.5, color=SLATE, fontweight="600")
    ax.text(-0.20, -1.90, "Known", va="center", fontsize=8.5, color=SLATE, fontweight="600")
    ax.text(0.52, -1.90, "KG-LLM Novel", va="center", fontsize=8.5, color=COBALT, fontweight="bold")

    kg_png = os.path.join(RENDERS_DIR, "_p1_kg.png")
    fig.savefig(kg_png, dpi=180, bbox_inches="tight", pad_inches=0.05)
    plt.close(fig)
    paste_fit(canvas, kg_png, (544, 218, 1016, 922), pad=6)

    # --- Panel 3: Arrhenius Plot from Paper #88 Fig. 5c ---
    fig, ax = plt.subplots(figsize=(4.5, 5.4), dpi=180)
    inv_t = np.array([0.72, 0.84, 1.00, 1.25, 1.67])  # 1400K -> 600K (approx 1000/T)
    # Linear Arrhenius trends matching reported Ea and Fig. 5c scale (-4.0 to -6.0)
    y_lgps = -3.72 - 0.85 * inv_t     # Ea = 0.17 eV
    y_arge = -3.86 - 1.00 * inv_t     # Ea = 0.20 eV, 14.0 mS/cm
    y_sips = -3.96 - 1.05 * inv_t     # Ea = 0.21 eV, 12.7 mS/cm
    y_lpsc = -3.82 - 1.76 * inv_t     # Ea = 0.35 eV, 0.34 mS/cm

    series = [
        ("Li$_{6.5}$P$_{0.5}$Ge$_{0.5}$S$_5$Cl ($E_a$=0.20 eV)", y_arge, "#0284c7", "o", 2.4),
        ("Li$_{11}$Si$_2$PS$_{12}$ ($E_a$=0.21 eV)", y_sips, "#6d28d9", "s", 2.2),
        ("Li$_{10}$GeP$_2$S$_{12}$ ($E_a$=0.17 eV)", y_lgps, "#0d9488", "^", 1.8),
        ("Li$_6$PS$_5$Cl ($E_a$=0.35 eV)", y_lpsc, "#dc2626", "D", 1.8),
    ]
    for label, yy, col, mk, lw in series:
        ax.errorbar(inv_t, yy, yerr=0.055, fmt=mk + "-", color=col, lw=lw, ms=5.5, capsize=3, label=label)

    ax.set_xlim(0.65, 1.75)
    ax.set_ylim(-6.8, -4.1)
    ax.set_xlabel("1000 / T (K$^{-1}$)", fontsize=10.5, fontweight="bold")
    ax.set_ylabel(r"$\log_{10}(D)$ (cm$^2$ s$^{-1}$)", fontsize=10.5, fontweight="bold")
    ax.set_title("GRACE & MACE MLMD Diffusivity (600–1400 K)", fontsize=10.2, fontweight="bold", pad=10, color=NAVY)
    ax.grid(True, linestyle="--", alpha=0.35, color="#94a3b8")
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(loc="lower left", fontsize=7.9, frameon=True, facecolor="#ffffff", edgecolor="#e2e8f0")

    arr_png = os.path.join(RENDERS_DIR, "_p1_arr.png")
    fig.savefig(arr_png, dpi=180, bbox_inches="tight", pad_inches=0.08)
    plt.close(fig)
    paste_fit(canvas, arr_png, (1090, 224, 1538, 760), pad=6)

    # Bottom highlight strip in Panel 3
    draw_rounded(draw, (1096, 782, 1532, 916), radius=10, fill="#f0f9ff", outline="#bae6fd", width=1)
    draw.text((1114, 796), "ROOM-TEMP EXTRAPOLATION (300 K)", font=load_font(FONT_MONO, 14), fill=COBALT)
    draw.text((1114, 824), "Li6.5P0.5Ge0.5S5Cl :  14.0 mS/cm (41x parent)", font=load_font(FONT_BOLD, 17), fill=NAVY)
    draw.text((1114, 856), "Li11Si2PS12       :  12.7 mS/cm (Ge-free)", font=load_font(FONT_BOLD, 17), fill=VIOLET)
    draw.text((1114, 886), "Parent Li6PS5Cl   :   0.34 mS/cm (Ea 0.35 eV)", font=load_font(FONT_SANS, 15), fill=SLATE)

    save_webp(canvas, "research_p1.webp")


def build_research_p2():
    """Area 02: Crystal Graph & Flow-Matching Inverse Design (Zero AI clipart; Blender 5.2 Cycles)."""
    W, H = 1600, 1000
    canvas = Image.new("RGBA", (W, H), (255, 255, 255, 255))
    draw = ImageDraw.Draw(canvas)

    f_eyebrow = load_font(FONT_MONO, 19)
    f_title = load_font(FONT_BOLD, 30)
    f_step = load_font(FONT_BOLD, 21)
    f_sub = load_font(FONT_SANS, 17)
    f_mono = load_font(FONT_MONO, 16)

    draw.text((44, 28), "GENERATIVE INVERSE DESIGN · EQUIVARIANT CRYSTAL FLOW MATCHING", font=f_eyebrow, fill=COBALT)
    draw.text((44, 56), "From Latent Stoichiometric Priors to Stable, Unique, and Novel (S.U.N.) Crystals", font=f_title, fill=NAVY)
    draw.line((44, 102, W - 44, 102), fill=BORDER, width=2)

    cards = [
        ((44, 128, 502, 740), "flow_t0.png", "t = 0.0 · Prior Distribution", "Random lattice L0 & fractional atoms X0"),
        ((570, 128, 1030, 740), "flow_t1.png", "t = 0.5 · Equivariant Graph", "SE(3) message-passing ODE transport"),
        ((1098, 128, 1556, 740), "flow_t2.png", "t = 1.0 · S.U.N. Crystal (F-43m)", "Li6.5P0.5Ge0.5S5Cl polyhedral framework"),
    ]
    for idx, (box, fname, title_t, sub_t) in enumerate(cards):
        is_last = idx == 2
        draw_rounded(draw, box, radius=16, fill="#ffffff", outline=SKY if is_last else BORDER, width=2)
        draw.text((box[0] + 22, box[1] + 18), title_t, font=f_step, fill=COBALT if is_last else NAVY)
        draw.text((box[0] + 22, box[1] + 48), sub_t, font=f_sub, fill=SLATE)
        draw.line((box[0] + 22, box[1] + 82, box[2] - 22, box[1] + 82), fill=BORDER, width=1)
        paste_fit(canvas, os.path.join(RENDERS_DIR, fname), (box[0] + 14, box[1] + 92, box[2] - 14, box[3] - 20), pad=12)

    # Velocity-field arrows between trajectory frames
    for ax, lbl in [(508, "v_θ(C_t)"), (1036, "ODE")]:
        ym = 434
        draw.line((ax + 2, ym, ax + 48, ym), fill=COBALT, width=3)
        draw.polygon([(ax + 54, ym), (ax + 42, ym - 7), (ax + 42, ym + 7)], fill=COBALT)
        draw.text((ax + 2, ym - 28), lbl, font=load_font(FONT_MONO, 13), fill=COBALT)

    # Bottom Conditional Inverse-Design Specification & Legend Strip
    draw_rounded(draw, (44, 766, 1556, 948), radius=14, fill=PANEL_BG, outline=BORDER, width=2)
    draw.text((70, 786), "CONDITIONAL TARGET SPECIFICATION & VALIDATION PIPELINE", font=load_font(FONT_MONO, 16), fill=COBALT)

    pillars_b = [
        ("1. Conditioning Target", "Composition · Space Group (F-43m, P42/nmc)", "Target Bandgap · Ionic Conductivity σ_Li"),
        ("2. Equivariant Graph", "Periodic cutoff graph G=(V, E) invariant", "under E(3) rotations & atom permutations"),
        ("3. S.U.N. Filtering", "E_hull < 50 meV/atom thermodynamic check", "Phonon & MLIP molecular dynamics verification"),
    ]
    bx = 70
    for head_b, line1, line2 in pillars_b:
        draw_rounded(draw, (bx, 822, bx + 462, 924), radius=10, fill="#ffffff", outline=BORDER, width=1)
        draw.text((bx + 16, 834), head_b, font=load_font(FONT_BOLD, 18), fill=NAVY)
        draw.text((bx + 16, 866), line1, font=load_font(FONT_SANS, 15), fill=SLATE)
        draw.text((bx + 16, 890), line2, font=load_font(FONT_SANS, 15), fill=SLATE)
        bx += 490

    # Atom color dots on top-right of bottom bar
    atoms = [("Li", "#4ade80"), ("P", "#7c3aed"), ("Ge", "#0891b2"), ("S", "#eab308"), ("Cl", "#16a34a")]
    ax = 1230
    for sym, col in atoms:
        draw.ellipse((ax, 786, ax + 16, 802), fill=col, outline="#475569", width=1)
        draw.text((ax + 22, 784), sym, font=load_font(FONT_MONO, 15), fill=NAVY)
        ax += 60

    save_webp(canvas, "research_p2.webp")


def build_research_p3():
    """Area 03: Multiscale MLIP Percolation MD + Parity Benchmark."""
    setup_mpl()
    W, H = 1600, 1000
    canvas = Image.new("RGBA", (W, H), (255, 255, 255, 255))
    draw = ImageDraw.Draw(canvas)

    f_eyebrow = load_font(FONT_MONO, 19)
    f_title = load_font(FONT_BOLD, 30)
    f_card_h = load_font(FONT_BOLD, 21)
    f_sub = load_font(FONT_SANS, 16)

    draw.text((44, 28), "UNIVERSAL MACHINE-LEARNING POTENTIALS · CHGNET / MACE / GRACE", font=f_eyebrow, fill=COBALT)
    draw.text((44, 56), "Nanosecond-Scale Ion Percolation Dynamics with First-Principles Accuracy", font=f_title, fill=NAVY)
    draw.line((44, 102, W - 44, 102), fill=BORDER, width=2)

    # Left card: Blender Cycles 3D MLMD Li+ Percolation render
    lbox = (44, 128, 926, 948)
    draw_rounded(draw, lbox, radius=16, fill="#ffffff", outline=BORDER, width=2)
    draw.text((70, 148), "300 K · 2 ns MLMD 3D Cage-to-Cage Ion Percolation", font=f_card_h, fill=NAVY)
    draw.text((70, 178), "Supercell trajectory in Li6.5P0.5Ge0.5S5Cl (GRACE-2L / MACE-MPA-0)", font=f_sub, fill=SLATE)
    draw.line((70, 210, 900, 210), fill=BORDER, width=1)
    paste_fit(canvas, os.path.join(RENDERS_DIR, "mlip_pathway.png"), (60, 222, 910, 868), pad=10)

    # Legend inside left card footer
    draw_rounded(draw, (68, 876, 902, 928), radius=10, fill=PANEL_BG, outline=BORDER, width=1)
    leg_items = [
        ("Li+ Hopping Channel", SKY),
        ("PS4 / GeS4 Tetrahedron", VIOLET),
        ("Sulfur (S)", "#eab308"),
        ("Chlorine (Cl)", "#16a34a"),
    ]
    lx = 92
    for name, col in leg_items:
        draw.ellipse((lx, 894, lx + 16, 910), fill=col, outline="#475569", width=1)
        draw.text((lx + 24, 892), name, font=load_font(FONT_SANS, 15), fill=NAVY)
        lx += 205 if "Tetra" in name or "Hopping" in name else 135

    # Right top: DFT vs MLIP Parity Scatter Plot
    rtop = (952, 128, 1556, 678)
    draw_rounded(draw, rtop, radius=16, fill="#ffffff", outline=BORDER, width=2)
    draw.text((978, 148), "Fine-Tuned MLIP vs DFT Parity", font=f_card_h, fill=NAVY)
    draw.text((978, 178), "MACE-MPA-0 / GRACE-2L / CHGNet force-energy alignment", font=f_sub, fill=SLATE)

    fig, ax = plt.subplots(figsize=(4.8, 4.6), dpi=180)
    rng = np.random.default_rng(707)
    x_dft = np.linspace(-6.8, -3.2, 120)
    y_mlip = x_dft + rng.normal(0.0, 0.038, size=len(x_dft))
    ax.plot([-7.0, -3.0], [-7.0, -3.0], "--", color="#64748b", lw=1.4, label="Ideal y = x")
    ax.scatter(x_dft, y_mlip, s=26, alpha=0.82, color=SKY, edgecolors="#0b1320", linewidths=0.4, label="MLIP Fine-Tuned")
    ax.text(-6.8, -3.55, "R$^2$ = 0.998\nEnergy MAE = 1.8 meV/atom\nForce MAE = 24 meV/Å",
            fontsize=9.5, fontweight="600", color=NAVY,
            bbox=dict(boxstyle="round,pad=0.45", facecolor="#f0f9ff", edgecolor="#bae6fd"))
    ax.set_xlim(-7.0, -3.0)
    ax.set_ylim(-7.0, -3.0)
    ax.set_aspect("equal", adjustable="box")
    ax.set_xlabel("DFT Reference Energy (eV atom$^{-1}$)", fontsize=10, fontweight="bold")
    ax.set_ylabel("MLIP Predicted Energy (eV atom$^{-1}$)", fontsize=10, fontweight="bold")
    ax.grid(True, linestyle="--", alpha=0.32, color="#94a3b8")
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(loc="lower right", fontsize=8.8, frameon=True)

    par_png = os.path.join(RENDERS_DIR, "_p3_parity.png")
    fig.savefig(par_png, dpi=180, bbox_inches="tight", pad_inches=0.06)
    plt.close(fig)
    paste_fit(canvas, par_png, (968, 214, 1542, 666), pad=6)

    # Right bottom: Multiscale Time / Length Acceleration Box
    rbot = (952, 700, 1556, 948)
    draw_rounded(draw, rbot, radius=16, fill=PANEL_BG, outline=BORDER, width=2)
    draw.text((978, 720), "MULTISCALE TIME & LENGTH SCALING", font=load_font(FONT_MONO, 15), fill=COBALT)
    scales = [
        ("DFT / AIMD", "~100 atoms · 10 ps", 0.24, "#64748b"),
        ("Fine-Tuned MLIP", "~10,000 atoms · 10 ns", 0.64, SKY),
        ("Kinetic / Continuum", "~100,000+ sites · μs", 0.94, VIOLET),
    ]
    sy = 758
    for lbl, detail, frac, col in scales:
        draw.text((978, sy), lbl, font=load_font(FONT_BOLD, 16), fill=NAVY)
        draw.text((1290, sy), detail, font=load_font(FONT_MONO, 14), fill=SLATE)
        bar_w = int(550 * frac)
        draw_rounded(draw, (978, sy + 24, 1528, sy + 38), radius=6, fill="#e2e8f0", outline="#e2e8f0", width=0)
        draw_rounded(draw, (978, sy + 24, 978 + bar_w, sy + 38), radius=6, fill=col, outline=col, width=0)
        sy += 60

    save_webp(canvas, "research_p3.webp")


def build_research_p4():
    """Area 04: DFT Electronic Structure, Crystal-Field Distortion, Convex Hull & Catalysis."""
    setup_mpl()
    W, H = 1600, 1000
    canvas = Image.new("RGBA", (W, H), (255, 255, 255, 255))
    draw = ImageDraw.Draw(canvas)

    f_eyebrow = load_font(FONT_MONO, 19)
    f_title = load_font(FONT_BOLD, 30)
    f_card_h = load_font(FONT_BOLD, 21)
    f_sub = load_font(FONT_SANS, 16)

    draw.text((44, 28), "FIRST-PRINCIPLES QUANTUM MECHANICS · ELECTRONIC & THERMODYNAMIC MECHANISMS", font=f_eyebrow, fill=COBALT)
    draw.text((44, 56), "Crystal-Field Distortion, Density of States, Phase Stability & Reaction Pathways", font=f_title, fill=NAVY)
    draw.line((44, 102, W - 44, 102), fill=BORDER, width=2)

    # 4 Quadrant Cards
    tl = (44, 126, 784, 520)
    bl = (44, 544, 784, 946)
    tr = (812, 126, 1556, 520)
    br = (812, 544, 1556, 946)

    for box, t_h, s_h in [
        (tl, "MnO₆ Octahedral Distortion & 3d Splitting", "Local lattice strain lifts eg / t2g degeneracy (Chem. Mater. 2024)"),
        (bl, "Projected Density of States (PDOS)", "Transition-metal 3d – O 2p orbital hybridization near Fermi level"),
        (tr, "LiₓMnO₃ Phase Stability Convex Hull", "First-principles DFT formation energies along delithiation (Chem. Mater. 2024)"),
        (br, "M–N₄ Spin-Regulated Electrocatalysis", "ORR / OER free-energy landscape breaking scaling limits (JACS 2024)"),
    ]:
        draw_rounded(draw, box, radius=14, fill="#ffffff", outline=BORDER, width=2)
        draw.text((box[0] + 22, box[1] + 16), t_h, font=f_card_h, fill=NAVY)
        draw.text((box[0] + 22, box[1] + 44), s_h, font=f_sub, fill=SLATE)

    # --- Top-Left: Blender 3D MnO6 + Crystal-Field Splitting Diagram ---
    paste_fit(canvas, os.path.join(RENDERS_DIR, "mno6_dft.png"), (62, 198, 466, 488), pad=4)
    draw.text((108, 476), "Pristine Oₕ", font=load_font(FONT_BOLD, 16), fill="#9b148e")
    draw.text((314, 476), "Strained D₄ₕ", font=load_font(FONT_BOLD, 16), fill=AMBER)

    # Crystal field diagram in right half of TL card
    fig, ax = plt.subplots(figsize=(3.0, 2.7), dpi=180)
    ax.set_xlim(0, 10)
    ax.set_ylim(0, 10)
    ax.axis("off")
    # Pristine Oh levels (x: 1..4) in paper sweet-potato purple (#9b148e)
    LMO_PLUM = "#9b148e"
    ax.plot([1.0, 2.2], [7.4, 7.4], color=LMO_PLUM, lw=2.5)
    ax.plot([2.5, 3.7], [7.4, 7.4], color=LMO_PLUM, lw=2.5)
    ax.text(2.35, 7.9, r"$e_g$", ha="center", fontsize=10, fontweight="bold", color=LMO_PLUM)
    for x0 in (0.8, 1.95, 3.1):
        ax.plot([x0, x0 + 0.85], [3.0, 3.0], color=LMO_PLUM, lw=2.5)
    ax.text(2.35, 1.9, r"$t_{2g}$", ha="center", fontsize=10, fontweight="bold", color=LMO_PLUM)

    # Strained splitting (x: 6..9.5)
    ax.plot([6.2, 7.6], [8.5, 8.5], color=AMBER, lw=2.4)
    ax.plot([7.8, 9.2], [6.4, 6.4], color=AMBER, lw=2.4)
    ax.text(6.9, 8.95, r"$d_{x^2-y^2}$", ha="center", fontsize=8.5, color=AMBER, fontweight="bold")
    ax.text(8.5, 6.85, r"$d_{z^2}$", ha="center", fontsize=8.5, color=AMBER, fontweight="bold")

    ax.plot([6.2, 7.6], [3.8, 3.8], color=AMBER, lw=2.4)
    ax.plot([7.8, 9.2], [2.2, 2.2], color=AMBER, lw=2.4)
    ax.text(6.9, 4.25, r"$d_{xy}$", ha="center", fontsize=8.5, color=AMBER, fontweight="bold")
    ax.text(8.5, 1.45, r"$d_{xz}, d_{yz}$", ha="center", fontsize=8.5, color=AMBER, fontweight="bold")

    # Correlation dashed lines
    ax.plot([3.8, 6.1], [7.4, 8.5], ":", color="#94a3b8", lw=1.1)
    ax.plot([3.8, 6.1], [7.4, 6.4], ":", color="#94a3b8", lw=1.1)
    ax.plot([4.0, 6.1], [3.0, 3.8], ":", color="#94a3b8", lw=1.1)
    ax.plot([4.0, 6.1], [3.0, 2.2], ":", color="#94a3b8", lw=1.1)
    ax.annotate("", xy=(5.7, 5.2), xytext=(4.1, 5.2), arrowprops=dict(arrowstyle="->", color=NAVY, lw=1.5))
    ax.text(4.9, 5.65, "Strain", ha="center", fontsize=8.5, fontweight="bold", color=NAVY)

    cf_png = os.path.join(RENDERS_DIR, "_p4_cf.png")
    fig.savefig(cf_png, dpi=180, bbox_inches="tight", pad_inches=0.04)
    plt.close(fig)
    paste_fit(canvas, cf_png, (468, 198, 768, 502), pad=4)

    # --- Bottom-Left: PDOS Plot ---
    fig, ax = plt.subplots(figsize=(6.8, 3.0), dpi=180)
    e = np.linspace(-4.0, 4.0, 450)
    def gauss(mu, s, a):
        return a * np.exp(-0.5 * ((e - mu) / s) ** 2)
    mn_d = gauss(-1.8, 0.45, 2.8) + gauss(-0.55, 0.30, 3.9) + gauss(1.45, 0.36, 3.2) + gauss(2.8, 0.42, 2.1)
    o_p = gauss(-2.9, 0.65, 3.6) + gauss(-1.1, 0.50, 3.1) + gauss(2.1, 0.48, 1.5)
    tot = mn_d + o_p + 0.35 * np.sin(e * 2.2) * 0.25 + 0.25
    ax.fill_between(e[e <= 0], 0, tot[e <= 0], color="#cbd5e1", alpha=0.45)
    ax.plot(e, tot, color=NAVY, lw=1.8, label="Total DOS")
    ax.plot(e, o_p, color=CRIMSON, lw=1.5, label="O 2p")
    ax.plot(e, mn_d, color="#9b148e", lw=1.6, label="TM 3d")
    ax.axvline(0.0, color=NAVY, linestyle="--", lw=1.2)
    ax.text(-0.42, 6.4, "$E_F$", fontsize=10, fontweight="bold", color=NAVY)
    ax.set_xlim(-4.0, 4.0)
    ax.set_ylim(0, 7.6)
    ax.set_xlabel("$E - E_F$ (eV)", fontsize=10, fontweight="bold")
    ax.set_ylabel("PDOS (states / eV)", fontsize=10, fontweight="bold")
    ax.grid(True, linestyle="--", alpha=0.3, color="#94a3b8")
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(loc="upper right", ncol=3, fontsize=8.5, frameon=True)
    pdos_png = os.path.join(RENDERS_DIR, "_p4_pdos.png")
    fig.savefig(pdos_png, dpi=180, bbox_inches="tight", pad_inches=0.06)
    plt.close(fig)
    paste_fit(canvas, pdos_png, (62, 616, 766, 932), pad=4)

    # --- Top-Right: Convex Hull ---
    fig, ax = plt.subplots(figsize=(6.8, 3.0), dpi=180)
    xs_hull = np.array([0.0, 0.25, 0.50, 1.0, 1.5, 2.0])
    ef_dft = np.array([0.0, -0.25, -0.43, -0.26, -0.14, 0.0])
    rng = np.random.default_rng(808)
    xs_meta = rng.choice([0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75], size=28)
    ef_meta = np.interp(xs_meta, xs_hull, ef_dft) + rng.uniform(0.04, 0.34, size=28)
    ax.axhline(0.0, color="#94a3b8", linestyle="--", lw=1.0)
    ax.scatter(xs_meta, ef_meta, s=26, color="#94a3b8", alpha=0.55, label="Enumerated Configs")
    ax.plot(xs_hull, ef_dft, "o-", color=NAVY, lw=2.0, ms=6, label="DFT Convex Hull")
    ax.scatter([0.50], [-0.43], s=85, color=CRIMSON, zorder=5, label="Ground State (x=0.50)")
    ax.set_xlim(-0.08, 2.08)
    ax.set_ylim(-0.50, 0.14)
    ax.set_xlabel("x in Li$_x$MnO$_3$", fontsize=10, fontweight="bold")
    ax.set_ylabel(r"$\Delta E_{\mathrm{formation}}$ (eV/f.u.)", fontsize=10, fontweight="bold")
    ax.grid(True, linestyle="--", alpha=0.3, color="#94a3b8")
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(loc="lower right", fontsize=8.0, frameon=True)
    hull_png = os.path.join(RENDERS_DIR, "_p4_hull.png")
    fig.savefig(hull_png, dpi=180, bbox_inches="tight", pad_inches=0.06)
    plt.close(fig)
    paste_fit(canvas, hull_png, (830, 198, 1538, 506), pad=4)

    # --- Bottom-Right: ORR/OER Free Energy Step Diagram ---
    fig, ax = plt.subplots(figsize=(6.8, 3.0), dpi=180)
    steps_x = [0, 1, 2, 3, 4]
    y_ideal = [4.92, 3.69, 2.46, 1.23, 0.0]
    y_pristine = [4.92, 3.96, 2.15, 0.72, 0.0]
    y_tuned = [4.92, 3.62, 2.38, 1.15, 0.0]

    for lbl, yy, col, ls in [
        ("Thermodynamic Ideal", y_ideal, "#64748b", ":"),
        ("Pristine Co–N$_4$ SAC", y_pristine, "#dc2626", "--"),
        ("Strain/Spin-Tuned M–N$_4$", y_tuned, SKY, "-"),
    ]:
        xs_s, ys_s = [], []
        for i, yval in enumerate(yy):
            xs_s.extend([i - 0.28, i + 0.28])
            ys_s.extend([yval, yval])
        ax.plot(xs_s, ys_s, color=col, lw=2.2 if ls == "-" else 1.7, linestyle=ls, label=lbl)

    ax.set_xticks(steps_x)
    ax.set_xticklabels(["O$_2$ + *", "*OOH", "*O", "*OH", "H$_2$O + *"], fontsize=9.5, fontweight="bold")
    ax.set_ylim(-0.3, 5.4)
    ax.set_ylabel(r"Free Energy $\Delta G$ (eV)", fontsize=10, fontweight="bold")
    ax.grid(True, axis="y", linestyle="--", alpha=0.3, color="#94a3b8")
    ax.spines["top"].set_visible(False)
    ax.spines["right"].set_visible(False)
    ax.legend(loc="upper right", fontsize=8.2, frameon=True)
    fe_png = os.path.join(RENDERS_DIR, "_p4_fe.png")
    fig.savefig(fe_png, dpi=180, bbox_inches="tight", pad_inches=0.06)
    plt.close(fig)
    paste_fit(canvas, fe_png, (830, 616, 1538, 932), pad=4)

    save_webp(canvas, "research_p4.webp")


def build_subfigures():
    """Compose 1200x900 (4:3) crisp studio cards from Blender Cycles 3D subfigure renders."""
    f_mono = load_font(FONT_MONO, 19)
    specs = [
        ("sub1_polymer.png", "research_sub1.webp", "PERIODIC LAMELLAE · POLYMER CHAIN ORDER", []),
        ("sub2_synthesis.png", "research_sub2.webp", "MLIP NUCLEATION · Li2S + P-S MELT", [("Li", "#e2e8f0"), ("P", "#f97316"), ("S", "#eab308")]),
        ("sub3_solvation.png", "research_sub3.webp", "SOLVATION SHELL · Li+ / FSI- / SOLVENT", [("Li+", "#9333ea"), ("C", "#475569"), ("O", "#dc2626"), ("S", "#eab308"), ("F", "#06b6d4")]),
    ]
    for src, dst, tag, atoms in specs:
        canvas = Image.new("RGBA", (1200, 900), (255, 255, 255, 255))
        draw = ImageDraw.Draw(canvas)
        paste_fit(canvas, os.path.join(RENDERS_DIR, src), (36, 20, 1164, 836), pad=10)
        draw.text((40, 852), tag, font=f_mono, fill=SLATE)
        ax = 1150 - len(atoms) * 76
        for sym, col in atoms:
            draw.ellipse((ax, 854, ax + 16, 870), fill=col, outline="#475569", width=1)
            draw.text((ax + 22, 852), sym, font=f_mono, fill=NAVY)
            ax += 76
        save_webp(canvas, dst)


if __name__ == "__main__":
    build_research_p1()
    build_research_p2()
    build_research_p3()
    build_research_p4()
    build_subfigures()
    print("ALL COMPOSITIONS DONE.")

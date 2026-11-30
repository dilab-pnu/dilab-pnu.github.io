import os
from PIL import Image, ImageDraw, ImageFont

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
TEX_DIR = str(REPO_ROOT / "tools" / "_build" / "kg_tex")
os.makedirs(TEX_DIR, exist_ok=True)


def load_font(size, bold=True):
    candidates = (
        [
            r"C:\Windows\Fonts\segoeuib.ttf",
            r"C:\Windows\Fonts\arialbd.ttf",
            r"C:\Windows\Fonts\calibrib.ttf",
        ]
        if bold
        else [
            r"C:\Windows\Fonts\segoeui.ttf",
            r"C:\Windows\Fonts\arial.ttf",
            r"C:\Windows\Fonts\calibri.ttf",
        ]
    )
    for p in candidates:
        if os.path.exists(p):
            return ImageFont.truetype(p, size=size)
    return ImageFont.load_default()


def make_disc_tex(fname, bg_rgb, line1, line2=None, text_rgb=(255, 255, 255), ring_rgb=None):
    """Circular Neo4j graph node texture matching JKAAI 2026 Fig. 4b & 4c."""
    sz = 512
    im = Image.new("RGB", (sz, sz), bg_rgb)
    dr = ImageDraw.Draw(im)
    if ring_rgb is not None:
        dr.ellipse([14, 14, sz - 14, sz - 14], outline=ring_rgb, width=14)

    cx = sz // 2
    if line2:
        f1 = load_font(74 if len(line1) <= 9 else (58 if len(line1) <= 13 else 44), bold=True)
        f2 = load_font(48, bold=False)
        dr.text((cx, int(sz * 0.42)), line1, fill=text_rgb, font=f1, anchor="mm")
        dr.text((cx, int(sz * 0.64)), line2, fill=text_rgb, font=f2, anchor="mm")
    else:
        f1 = load_font(128 if len(line1) <= 2 else (88 if len(line1) <= 6 else 64), bold=True)
        dr.text((cx, cx), line1, fill=text_rgb, font=f1, anchor="mm")

    im.save(os.path.join(TEX_DIR, fname), format="PNG")


def main():
    # Exact Fig. 4b/4c 3-class Neo4j Knowledge Graph palette:
    # Element = Warm Gold (#EAB85C), Material = Coral Terracotta (#DF7A6B), Performance = Slate Periwinkle (#6D8FBA)
    col_elem = (234, 184, 92)
    col_mat = (223, 122, 107)
    col_MatNew = (209, 90, 76)
    col_perf = (109, 143, 186)
    col_perf_hi = (72, 114, 168)

    # 1. Element Nodes (Gold hubs)
    for el in ["Li", "P", "S", "Ge", "Cl", "Si", "Sn", "Br", "I"]:
        make_disc_tex(f"el_{el}.png", col_elem, el, text_rgb=(30, 41, 59), ring_rgb=(214, 158, 62))

    # 2. Material Nodes (Coral discs: composition + space group)
    mats = [
        ("m_lpscl",  "Li6PS5Cl",       "F-43m",   col_mat),
        ("m_lgps",   "Li10GeP2S12",    "P42/nmc", col_mat),
        ("m_lpgscl", "Li6.5P.5Ge.5S5Cl","F-43m*", col_MatNew),
        ("m_lsps",   "Li11Si2PS12",    "P42/nmc*",col_MatNew),
        ("m_l7p3s11","Li7P3S11",       "P-1",     col_mat),
        ("m_l3ps4",  "Li3PS4",         "Pnma",    col_mat),
        ("m_lsnps",  "Li10SnP2S12",    "P42/nmc", col_mat),
        ("m_lpsbr",  "Li6PS5Br",       "F-43m",   col_mat),
        ("m_lpsi",   "Li6PS5I",        "F-43m",   col_mat),
        ("m_lgps2",  "Li3.25Ge.25P.75S4","Pnma",  col_mat),
    ]
    for fid, f1, f2, c in mats:
        make_disc_tex(f"{fid}.png", c, f1, f2, text_rgb=(255, 255, 255), ring_rgb=(188, 92, 78))

    # 3. Performance Nodes (Slate-blue discs: room-temp conductivity mS/cm)
    perfs = [
        ("p_19",   "19.0", "mS/cm", col_perf_hi),
        ("p_14",   "14.0", "mS/cm", col_perf_hi),
        ("p_12_7", "12.7", "mS/cm", col_perf_hi),
        ("p_7_0",  "7.0",  "mS/cm", col_perf),
        ("p_3_2",  "3.2",  "mS/cm", col_perf),
        ("p_2_2",  "2.2",  "mS/cm", col_perf),
        ("p_1_4",  "1.4",  "mS/cm", col_perf),
        ("p_0_34", "0.34", "mS/cm", col_perf),
        ("p_0_16", "0.16", "mS/cm", col_perf),
        ("p_0_01", "0.01", "mS/cm", col_perf),
    ]
    for pid, v1, v2, c in perfs:
        make_disc_tex(f"{pid}.png", c, v1, v2, text_rgb=(255, 255, 255), ring_rgb=(84, 118, 162))

    print("NEO4J_KG_TEXTURES_BUILT")


if __name__ == "__main__":
    main()

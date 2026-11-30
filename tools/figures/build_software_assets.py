import os
from PIL import Image

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
SRC_DIR = str(REPO_ROOT.parent / "atomic-blender")
DST_DIR = str(REPO_ROOT / "assets")


def save_rgba_webp(src_path, dst_name, max_side):
    im = Image.open(src_path).convert("RGBA")
    if max(im.size) > max_side:
        im.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    out = os.path.join(DST_DIR, dst_name)
    im.save(out, format="WEBP", quality=94, method=6)
    print(f"SAVED RGBA {out}: {im.size}")


def save_white_bg_webp(src_path, dst_name, max_side, quality=92):
    im = Image.open(src_path).convert("RGBA")
    bg = Image.new("RGBA", im.size, (255, 255, 255, 255))
    comp = Image.alpha_composite(bg, im).convert("RGB")
    if max(comp.size) > max_side:
        comp.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    out = os.path.join(DST_DIR, dst_name)
    comp.save(out, format="WEBP", quality=quality, method=6)
    print(f"SAVED RGB {out}: {comp.size}")


def main():
    save_rgba_webp(os.path.join(SRC_DIR, "atomic_blender", "assets", "logo.png"), "abs_logo.webp", 256)

    gui_im = Image.open(os.path.join(SRC_DIR, "examples", "renders", "gui_welcome_screen.png")).convert("RGB")
    if gui_im.width > 1280:
        gui_im.thumbnail((1280, 1280), Image.Resampling.LANCZOS)
    gui_out = os.path.join(DST_DIR, "abs_gui.webp")
    gui_im.save(gui_out, format="WEBP", quality=90, method=6)
    print(f"SAVED GUI {gui_out}: {gui_im.size}")

    save_white_bg_webp(os.path.join(SRC_DIR, "examples", "renders", "fcc_cu_bulk.png"), "abs_cu_bulk.webp", 720)
    save_white_bg_webp(os.path.join(SRC_DIR, "examples", "renders", "co_on_pt111.png"), "abs_co_pt111.webp", 720)
    save_white_bg_webp(os.path.join(SRC_DIR, "examples", "renders", "water_box.png"), "abs_water_box.webp", 720)


if __name__ == "__main__":
    main()

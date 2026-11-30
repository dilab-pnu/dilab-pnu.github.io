"""Download all carousel slides for every event on https://sites.google.com/view/kanggroup/photo.

Preserves slide 0's existing local asset path (assets/event_XX.webp/.jpg) and downloads
slides 2..N as compressed WebP (assets/event_XX_02.webp, ...) using the authenticated session cookie
acquired from the parent Google Sites HTML page.
"""

import html as htmllib
import http.cookiejar
import io
import json
from pathlib import Path
import re
import urllib.request
from PIL import Image, ImageOps

REPO_ROOT = Path(__file__).resolve().parents[2]
ASSETS_DIR = REPO_ROOT / "assets"
DATA_JS_PATH = REPO_ROOT / "js" / "data.js"
PHOTO_PAGE_URL = "https://sites.google.com/view/kanggroup/photo"

SLIDE_CAPTIONS = {
    "event_07": "전호제 교수님과 함께한 공업화학회~",
    "event_08": "Aloha!",
    "event_21": "안톤 교수님과 정현욱 박사님과 함께~",
    "event_28": "전호제 박사님과 함께~",
}


def fetch_section_images():
    cj = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [("User-Agent", "Mozilla/5.0")]

    raw = opener.open(PHOTO_PAGE_URL, timeout=25).read().decode("utf-8", errors="ignore")
    unesc = htmllib.unescape(raw).replace("\\u003d", "=").replace("\\u0026", "&").replace("\\/", "/")

    events = []
    for sec in unesc.split("<section ")[1:]:
        if "<footer" in sec:
            sec = sec.split("<footer")[0]
        urls = []
        seen = set()
        for m in re.finditer(r"https://sites\.google\.com/sitesv-images-rt/[^\s\"'<>\\)]+", sec):
            full_url = m.group(0)
            if full_url not in seen:
                seen.add(full_url)
                urls.append(full_url)
        if urls:
            events.append(urls)
    return opener, events


def download_webp(opener, exact_url: str, out_path: Path, max_dim: int = 1440) -> None:
    req = urllib.request.Request(
        exact_url,
        headers={"User-Agent": "Mozilla/5.0", "Referer": PHOTO_PAGE_URL},
    )
    with opener.open(req, timeout=25) as resp:
        blob = resp.read()
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(blob))).convert("RGB")
    w, h = img.size
    if max(w, h) > max_dim:
        if w >= h:
            img = img.resize((max_dim, int(round(h * max_dim / w))), Image.Resampling.LANCZOS)
        else:
            img = img.resize((int(round(w * max_dim / h)), max_dim), Image.Resampling.LANCZOS)
    img.save(out_path, format="WEBP", quality=82, method=6)


def main() -> None:
    opener, site_events = fetch_section_images()
    print(f"Fetched {len(site_events)} event sections, {sum(len(u) for u in site_events)} total images")
    if len(site_events) != 32 or sum(len(u) for u in site_events) != 95:
        raise RuntimeError(f"Expected 32 events / 95 images, got {len(site_events)} / {sum(len(u) for u in site_events)}")

    data_text = DATA_JS_PATH.read_text(encoding="utf-8")
    # Update photos array carefully using Python by evaluating data.js or preserving structure via JSON.
    # For now, save downloaded images and report mapping cleanly so data.js updater can consume it.
    manifest_out = REPO_ROOT / "tools" / "_build" / "photo_sync_manifest.json"
    manifest_out.parent.mkdir(parents=True, exist_ok=True)

    # Extract current event filenames from js/data.js
    photo_block = data_text[data_text.index("photos: [") :]
    cur_images = re.findall(r'image:\s*"(assets/event_[^"]+)"', photo_block)
    if len(cur_images) != len(site_events):
        raise RuntimeError(f"Photo count mismatch: data.js has {len(cur_images)}, Google Sites has {len(site_events)}")

    result = []
    downloaded = 0
    for idx, (primary_rel, urls) in enumerate(zip(cur_images, site_events)):
        stem = Path(primary_rel).stem  # e.g. event_02
        slide_paths = [primary_rel]
        for s_idx, base_url in enumerate(urls[1:], start=2):
            rel = f"assets/{stem}_{s_idx:02d}.webp"
            out_path = REPO_ROOT / rel
            if not out_path.exists() or out_path.stat().st_size == 0:
                try:
                    download_webp(opener, base_url, out_path)
                except urllib.error.HTTPError as e:
                    if e.code == 403:
                        opener, refreshed = fetch_section_images()
                        download_webp(opener, refreshed[idx][s_idx - 1], out_path)
                    else:
                        raise
                downloaded += 1
            slide_paths.append(rel)
        result.append(
            {
                "primary": primary_rel,
                "images": slide_paths,
                "caption": SLIDE_CAPTIONS.get(stem, ""),
            }
        )
        print(f"  {stem}: {len(slide_paths)} slides ready")

    manifest_out.write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Done! Newly downloaded {downloaded} slides; total {sum(len(r['images']) for r in result)} photos verified.")


if __name__ == "__main__":
    main()

"""Generate PWA icons (apple-touch-icon.png, favicon.ico, 192px icon) and manifest.webmanifest."""

import json
from pathlib import Path
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
SRC_LOGO = REPO_ROOT / "assets" / "logos" / "logo_w4_512.png"


def main() -> None:
    if not SRC_LOGO.exists():
        raise FileNotFoundError(f"Missing source logo: {SRC_LOGO}")

    base = Image.open(SRC_LOGO).convert("RGBA")
    opaque = Image.new("RGB", base.size, (255, 255, 255))
    opaque.paste(base, mask=base.split()[3])

    apple_icon = opaque.resize((180, 180), Image.Resampling.LANCZOS)
    apple_path = REPO_ROOT / "apple-touch-icon.png"
    apple_icon.save(apple_path, format="PNG", optimize=True)
    print(f"SAVED {apple_path}: {apple_icon.size} ({apple_icon.mode})")

    icon_192 = opaque.resize((192, 192), Image.Resampling.LANCZOS)
    icon_192_path = REPO_ROOT / "assets" / "logos" / "logo_w4_192.png"
    icon_192.save(icon_192_path, format="PNG", optimize=True)
    print(f"SAVED {icon_192_path}: {icon_192.size} ({icon_192.mode})")

    ico_path = REPO_ROOT / "favicon.ico"
    opaque.save(ico_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48)])
    print(f"SAVED {ico_path}")

    manifest = {
        "name": "Data Intelligence Lab · Kang Group @ PNU",
        "short_name": "DI Lab",
        "description": "Data Intelligence Lab (Kang Research Group), Department of Nanoenergy Engineering, Pusan National University.",
        "start_url": "./#calendar",
        "scope": "./",
        "display": "standalone",
        "background_color": "#ffffff",
        "theme_color": "#0f2942",
        "icons": [
            {
                "src": "assets/logos/logo_w4_192.png",
                "sizes": "192x192",
                "type": "image/png",
                "purpose": "any"
            },
            {
                "src": "assets/logos/logo_w4_512.png",
                "sizes": "512x512",
                "type": "image/png",
                "purpose": "any"
            },
            {
                "src": "assets/logos/logo_w4_bauhaus_di.svg",
                "sizes": "any",
                "type": "image/svg+xml",
                "purpose": "any"
            }
        ],
        "shortcuts": [
            {
                "name": "연구실 캘린더 (Lab Calendar)",
                "short_name": "캘린더",
                "description": "Data Intelligence Lab 구성원 전용 일정 캘린더",
                "url": "./#calendar",
                "icons": [
                    {
                        "src": "assets/logos/logo_w4_192.png",
                        "sizes": "192x192",
                        "type": "image/png"
                    }
                ]
            },
            {
                "name": "건의 게시판 (Suggestion Board)",
                "short_name": "건의게시판",
                "description": "Data Intelligence Lab 구성원 전용 실명 건의 게시판",
                "url": "./#board",
                "icons": [
                    {
                        "src": "assets/logos/logo_w4_192.png",
                        "sizes": "192x192",
                        "type": "image/png"
                    }
                ]
            }
        ]
    }
    manifest_path = REPO_ROOT / "manifest.webmanifest"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"SAVED {manifest_path}")


if __name__ == "__main__":
    main()

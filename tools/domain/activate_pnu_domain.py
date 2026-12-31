"""Activate PNU custom domain (e.g., dilab.pusan.ac.kr) for GitHub Pages after DNS propagates."""

from __future__ import annotations

import argparse
import re
import socket
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
INDEX_HTML = REPO_ROOT / "index.html"
CNAME_FILE = REPO_ROOT / "CNAME"

DEFAULT_DOMAIN = "dilab.pusan.ac.kr"
OLD_ORIGIN = "https://dilab-pnu.github.io"


def check_dns(domain: str) -> list[str]:
    """Resolve IPv4/IPv6 addresses for domain and return resolved IPs."""
    ips: list[str] = []
    try:
        infos = socket.getaddrinfo(domain, 443, type=socket.SOCK_STREAM)
        for info in infos:
            ip = str(info[4][0])
            if ip not in ips:
                ips.append(ip)
    except socket.gaierror:
        return []
    return ips


def update_index_html(domain: str, dry_run: bool = False) -> bool:
    """Update canonical, og:url, and og:image base URL in index.html to the custom domain."""
    if not INDEX_HTML.exists():
        raise FileNotFoundError(f"Missing {INDEX_HTML}")
    raw = INDEX_HTML.read_text(encoding="utf-8")
    new_origin = f"https://{domain}"
    updated = raw
    updated = re.sub(
        r'(<link\s+rel="canonical"\s+href=")https?://[^"/]+(/[^"]*")',
        rf"\1{new_origin}\2",
        updated,
    )
    updated = re.sub(
        r'(<meta\s+property="og:(?:url|image)"\s+content=")https?://[^"/]+(/[^"]*")',
        rf"\1{new_origin}\2",
        updated,
    )
    changed = updated != raw
    if changed and not dry_run:
        INDEX_HTML.write_text(updated, encoding="utf-8")
    return changed


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Verify PNU DNS propagation and switch GitHub Pages root CNAME + index.html metadata."
    )
    parser.add_argument(
        "--domain",
        default=DEFAULT_DOMAIN,
        help=f"Approved PNU domain (default: {DEFAULT_DOMAIN})",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Write CNAME even if DNS does not resolve yet (not recommended before PNU DNS setup).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Check DNS and show planned changes without modifying files.",
    )
    args = parser.parse_args()

    domain = args.domain.strip().lower().rstrip(".")
    if not domain or "/" in domain or " " in domain:
        print(f"[ERROR] Invalid domain hostname: {args.domain}", file=sys.stderr)
        return 2

    ips = check_dns(domain)
    if ips:
        print(f"[OK] DNS resolved {domain} -> {', '.join(ips)}")
    else:
        print(f"[WAIT] DNS does not resolve yet for {domain} (NXDOMAIN).")
        if not args.force:
            print(
                "Aborting without writing CNAME so dilab-pnu.github.io stays live.\n"
                "Re-run after PNU AX·정보화혁신본부 registers DNS (or pass --force if intentional).",
                file=sys.stderr,
            )
            return 1

    if args.dry_run:
        html_changed = update_index_html(domain, dry_run=True)
        print(f"[DRY-RUN] Would write {CNAME_FILE} = '{domain}'")
        print(f"[DRY-RUN] index.html URL update needed: {html_changed}")
        return 0

    CNAME_FILE.write_text(f"{domain}\n", encoding="utf-8")
    print(f"[WRITTEN] {CNAME_FILE} -> {domain}")
    if update_index_html(domain, dry_run=False):
        print(f"[UPDATED] {INDEX_HTML} canonical / og:url / og:image -> https://{domain}")
    else:
        print(f"[OK] {INDEX_HTML} already points to https://{domain}")

    print("\nNext steps:")
    print(f"1. git add CNAME index.html && git commit -m \"Switch custom domain to {domain}\" && git push")
    print("2. GitHub Repo Settings -> Pages -> Custom domain 확인 및 Enforce HTTPS 체크")
    print("3. workers/dilab-oauth/src/lib/http.js와 workers/yhih-multiplayer/src/lib/constants.js의 ALLOWED_ORIGINS 및 js/config.js siteOrigin 확인 후 `node tools/stamp.mjs --write` 실행")
    print("4. GitHub OAuth App 설정의 Homepage URL도 https://" + domain + "/ 로 확인")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

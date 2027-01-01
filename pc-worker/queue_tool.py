"""
CLI helper cho phep chinh Antigravity App (model Gemini 4 Neon)
truc tiep nhan chuong dang cho tu Cloudflare Workers va nop ban dich,
khong can bat ky API key nao!

Cach dung:
  python queue_tool.py claim
  python queue_tool.py complete <chapter_id> <path_to_translated_txt>
  python queue_tool.py fail <chapter_id> "<error_message>"
"""

import json
import os
import socket
import sys
import urllib.request
from pathlib import Path


def load_dotenv(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


load_dotenv(Path(__file__).parent / ".env")
CLOUDFLARE_URL = os.environ.get("CLOUDFLARE_URL", "http://127.0.0.1:8787").rstrip("/")
WORKER_SECRET = os.environ.get("WORKER_SECRET", "")
WORKER_ID = os.environ.get("WORKER_ID", f"antigravity-app-{socket.gethostname()}")


def api_post(path: str, payload: dict) -> dict:
    headers = {"Content-Type": "application/json"}
    if WORKER_SECRET:
        headers["X-Worker-Secret"] = WORKER_SECRET
    req = urllib.request.Request(
        f"{CLOUDFLARE_URL}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python queue_tool.py [claim|complete|fail] ...")
        sys.exit(1)

    cmd = sys.argv[1]
    if cmd == "claim":
        res = api_post(
            "/api/worker/claim",
            {"workerId": WORKER_ID, "name": "Antigravity App", "model": "Gemini 4 Neon"},
        )
        print(json.dumps(res, ensure_ascii=False, indent=2))
    elif cmd == "complete":
        if len(sys.argv) < 4:
            print("Usage: python queue_tool.py complete <chapter_id> <translated_file>")
            sys.exit(1)
        chapter_id = sys.argv[2]
        raw_output = Path(sys.argv[3]).read_text(encoding="utf-8")
        res = api_post(
            "/api/worker/complete",
            {"workerId": WORKER_ID, "chapterId": chapter_id, "rawOutput": raw_output},
        )
        print(json.dumps(res, ensure_ascii=False))
    elif cmd == "fail":
        chapter_id = sys.argv[2]
        err = sys.argv[3] if len(sys.argv) > 3 else "Unknown error"
        res = api_post(
            "/api/worker/fail",
            {"workerId": WORKER_ID, "chapterId": chapter_id, "error": err},
        )
        print(json.dumps(res, ensure_ascii=False))
    else:
        print(f"Unknown command: {cmd}")
        sys.exit(1)


if __name__ == "__main__":
    main()

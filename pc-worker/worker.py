"""
AI Novel Translator — Local PC Worker (Antigravity Neon & Multi-Provider Bridge)

Chay tren may tinh de tu dong nhan chuong tu Cloudflare Workers,
dich bang Antigravity (Gemini 4 Neon) hoac cac provider khac,
va day ket qua len lai Cloudflare D1 ngay ca khi dien thoai da tat.
"""

import asyncio
import json
import os
import socket
import subprocess
import sys
import time
import urllib.error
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
WORKER_ID = os.environ.get("WORKER_ID", f"pc-{socket.gethostname()}")
WORKER_NAME = os.environ.get("WORKER_NAME", f"PC ({socket.gethostname()})")
BACKEND = os.environ.get("BACKEND", "antigravity-sdk").lower()
MODEL_LABEL = os.environ.get("MODEL_LABEL", "Gemini 4 Neon")
POLL_INTERVAL = int(os.environ.get("POLL_INTERVAL", "5"))
MAX_CHUNK_CHARS = int(os.environ.get("MAX_CHUNK_CHARS", "5000"))


def api_post(path: str, payload: dict) -> dict:
    url = f"{CLOUDFLARE_URL}{path}"
    data = json.dumps(payload).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    if WORKER_SECRET:
        headers["X-Worker-Secret"] = WORKER_SECRET
    req = urllib.request.Request(url, data=data, headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode("utf-8"))


def split_chunks(text: str, max_chars: int = MAX_CHUNK_CHARS) -> list[str]:
    if len(text) <= max_chars:
        return [text]
    paragraphs = [p for p in text.split("\n") if p.strip()]
    chunks: list[str] = []
    current = ""
    for para in paragraphs:
        if len(current) + len(para) + 2 > max_chars and current:
            chunks.append(current.strip())
            current = para
        else:
            current = f"{current}\n\n{para}" if current else para
    if current.strip():
        chunks.append(current.strip())
    return chunks


async def translate_with_antigravity_sdk(system_prompt: str, user_prompt: str) -> str:
    try:
        from google.antigravity import Agent, LocalAgentConfig
    except ImportError as exc:
        raise RuntimeError(
            "Chua cai google-antigravity SDK. Chay: pip install google-antigravity"
        ) from exc

    config = LocalAgentConfig(system_instructions=system_prompt)
    async with Agent(config) as agent:
        response = await agent.chat(user_prompt)
        parts: list[str] = []
        async for token in response:
            parts.append(token)
        return "".join(parts).strip()


async def translate_with_agy_cli(system_prompt: str, user_prompt: str) -> str:
    full_prompt = f"{system_prompt}\n\n{user_prompt}"
    proc = await asyncio.to_thread(
        subprocess.run,
        ["agy", "-p", full_prompt],
        capture_output=True,
        text=True,
        encoding="utf-8",
        timeout=300,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"agy CLI loi ({proc.returncode}): {proc.stderr[:300]}")
    return proc.stdout.strip()


async def translate_with_gemini_api(system_prompt: str, user_prompt: str) -> str:
    keys = [k.strip() for k in os.environ.get("GEMINI_API_KEYS", os.environ.get("GEMINI_API_KEY", "")).split(",") if k.strip()]
    if not keys:
        raise RuntimeError("Thieu GEMINI_API_KEY / GEMINI_API_KEYS trong file .env")
    model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    last_err = None
    for key in keys:
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={key}"
        payload = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {"temperature": 0.4},
        }
        try:
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=180) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                parts = data["candidates"][0]["content"]["parts"]
                return "".join(p.get("text", "") for p in parts).strip()
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Gemini API that bai: {last_err}")


async def translate_with_openai(system_prompt: str, user_prompt: str) -> str:
    base_url = os.environ.get("OPENAI_BASE_URL", "http://127.0.0.1:11434/v1").rstrip("/")
    api_key = os.environ.get("OPENAI_API_KEY", "ollama")
    model = os.environ.get("OPENAI_MODEL", "qwen2.5:14b")
    payload = {
        "model": model,
        "temperature": 0.4,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    req = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=300) as resp:
        data = json.loads(resp.read().decode("utf-8"))
        return data["choices"][0]["message"]["content"].strip()


async def call_backend(system_prompt: str, user_prompt: str) -> str:
    if BACKEND == "antigravity-sdk":
        return await translate_with_antigravity_sdk(system_prompt, user_prompt)
    if BACKEND == "agy-cli":
        return await translate_with_agy_cli(system_prompt, user_prompt)
    if BACKEND == "gemini":
        return await translate_with_gemini_api(system_prompt, user_prompt)
    if BACKEND == "openai":
        return await translate_with_openai(system_prompt, user_prompt)
    raise RuntimeError(f"BACKEND khong hop le: {BACKEND}")


async def process_job(job: dict) -> None:
    chapter_id = job["chapterId"]
    ch_num = job.get("chapterNumber", "?")
    orig_title = job.get("originalTitle") or f"Chương {ch_num}"
    print(f"\n[JOB] Nhan chuong #{ch_num}: {orig_title} ({len(job['sourceText'])} ky tu)")

    chunks = split_chunks(job["sourceText"], MAX_CHUNK_CHARS)
    translated_title = orig_title
    translated_parts: list[str] = []

    for idx, chunk in enumerate(chunks):
        print(f"  -> Dang dich phan {idx + 1}/{len(chunks)} bang {BACKEND} ({MODEL_LABEL})...")
        if idx == 0:
            user_prompt = (
                f"Truyện: {job.get('novelTitle', '')}\n"
                f"Tiêu đề gốc: {orig_title}\n\n"
                f"--- NỘI DUNG GỐC (Phần 1/{len(chunks)}) ---\n{chunk}"
            )
        else:
            user_prompt = (
                f'Tiếp tục dịch phần {idx + 1}/{len(chunks)} của chương "{translated_title}". '
                f"Không cần lặp lại dòng TITLE, chỉ trả về nội dung dịch liền mạch:\n\n{chunk}"
            )

        raw = await call_backend(job["systemPrompt"], user_prompt)
        lines = raw.splitlines()
        if idx == 0 and lines and lines[0].strip().upper().startswith("TITLE:"):
            translated_title = lines[0].split(":", 1)[1].strip() or orig_title
            translated_parts.append("\n".join(lines[1:]).strip())
        else:
            cleaned = "\n".join(
                l for l in lines if not l.strip().upper().startswith("TITLE:")
            ).strip()
            translated_parts.append(cleaned)

    full_translation = "\n\n".join(p for p in translated_parts if p)
    api_post(
        "/api/worker/complete",
        {
            "workerId": WORKER_ID,
            "chapterId": chapter_id,
            "translatedTitle": translated_title,
            "translatedText": full_translation,
        },
    )
    print(f"[DONE] Hoan tat chuong #{ch_num}: {translated_title}")


async def main_loop() -> None:
    print("==============================================")
    print("  AI Novel Translator — PC Worker Bridge")
    print(f"  Cloudflare URL : {CLOUDFLARE_URL}")
    print(f"  Worker ID      : {WORKER_ID}")
    print(f"  Backend        : {BACKEND} ({MODEL_LABEL})")
    print("==============================================")
    print("Dang cho chuong moi tu Cloudflare... (Nhan Ctrl+C de dung)\n")

    while True:
        try:
            res = api_post(
                "/api/worker/claim",
                {
                    "workerId": WORKER_ID,
                    "name": WORKER_NAME,
                    "model": MODEL_LABEL,
                },
            )
            job = res.get("job")
            if job:
                try:
                    await process_job(job)
                except Exception as exc:
                    print(f"[ERROR] Loi dich chuong {job.get('chapterId')}: {exc}")
                    try:
                        api_post(
                            "/api/worker/fail",
                            {
                                "workerId": WORKER_ID,
                                "chapterId": job["chapterId"],
                                "error": str(exc)[:500],
                            },
                        )
                    except Exception:
                        pass
                continue
        except urllib.error.URLError as exc:
            print(f"[WARN] Khong ket noi duoc Cloudflare ({exc}). Thu lai sau {POLL_INTERVAL}s...")
        except Exception as exc:
            print(f"[WARN] Loi poll: {exc}")

        await asyncio.sleep(POLL_INTERVAL)


if __name__ == "__main__":
    try:
        asyncio.run(main_loop())
    except KeyboardInterrupt:
        print("\nDa dung PC Worker.")
        sys.exit(0)

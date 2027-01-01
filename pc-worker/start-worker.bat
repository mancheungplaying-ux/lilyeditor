@echo off
title AI Novel Translator - PC Worker (Antigravity Neon)
cd /d "%~dp0"
if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Da tao file .env tu .env.example. Hay mo .env de dien CLOUDFLARE_URL neu can!
)
python worker.py
pause

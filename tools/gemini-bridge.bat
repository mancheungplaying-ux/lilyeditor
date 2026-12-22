@echo off
chcp 65001 >nul
title LilyEditor - Gemini
node "%~dp0gemini-bridge.mjs" %*
pause

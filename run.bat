@echo off
setlocal
cd /d "%~dp0"
rem Gunakan venv jika tersedia, lalu Python di PATH. Tidak memakai path PC tertentu.
if exist ".venv\Scripts\python.exe" (
    ".venv\Scripts\python.exe" -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
) else (
    python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
)
pause

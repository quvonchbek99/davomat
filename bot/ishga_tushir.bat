@echo off
chcp 65001 >nul
cd /d "%~dp0"
where ffmpeg >nul 2>nul || (echo ffmpeg o'rnatilmoqda... & winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements & echo Oynani yopib, qayta ishga tushiring. & pause & exit /b)
python -m pip install -q -r requirements.txt
python davomat_bot.py %*
pause

@echo off
chcp 65001 >nul
cd /d "%~dp0"
title PADOK
where node >nul 2>nul
if errorlevel 1 (
  echo PADOK icin Node.js gerekli: https://nodejs.org
  pause
  exit /b 1
)
curl -s -o nul --max-time 2 http://localhost:5273/
if not errorlevel 1 (
  echo PADOK zaten calisiyor, tarayicida aciliyor.
  start "" http://localhost:5273/
  exit /b 0
)
if not exist node_modules call npm install
if errorlevel 1 goto hata
call npm run build
if errorlevel 1 goto hata
echo.
echo Oyun tarayicida aciliyor. Oynarken bu pencereyi kapatma.
call npm run preview -- --open
if errorlevel 1 goto hata
exit /b 0
:hata
echo.
echo PADOK baslatilamadi. Yukaridaki hataya bak.
pause
exit /b 1

@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   SPC HARDWARE STUDIO - KHOI DONG DEV
echo ============================================
echo.

if not exist "backend\.env" (
    if exist "backend\.env.example" (
        echo [1/4] Tao file backend\.env tu .env.example...
        copy "backend\.env.example" "backend\.env" >nul
    )
) else (
    echo [1/4] Da co backend\.env.
)

echo [2/4] Khoi dong PostgreSQL (Docker)...
docker compose up -d postgres
if errorlevel 1 (
    echo [LOI] Khong the chay docker compose. Hay dam bao Docker Desktop dang mo!
    pause
    exit /b 1
)

echo [3/4] Mo Backend (http://localhost:3001)...
start "SPC Backend" cmd /k "cd /d "%~dp0backend" && npm.cmd run dev"

echo [4/4] Mo Frontend (http://localhost:5173)...
start "SPC Frontend" cmd /k "cd /d "%~dp0frontend" && npm.cmd run dev"

echo.
echo ============================================
echo   DA MO XONG!
echo   Web: http://localhost:5173
echo   API: http://localhost:3001
echo.
echo   Luu y: Neu la lan dau chay tren may moi, hay chay trong thu muc backend:
echo     npx.cmd prisma db push
echo     npm.cmd run db:seed
echo ============================================
pause

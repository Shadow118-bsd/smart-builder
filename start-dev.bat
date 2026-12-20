@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ============================================
echo   SPC HARDWARE STUDIO - KHOI DONG DEV
echo ============================================
echo.

:: 0. Don dep cac tien trinh cu tren cong 3001 & 5173 (Docker hoac Node)
echo [0/4] Dang tat cac tien trinh cu (cong 3001, 5173) de tranh xung dot...
docker compose stop backend frontend >nul 2>&1
powershell -NoProfile -Command "foreach($p in 3001,5173){ Get-NetTCPConnection -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 0 } | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } }"
echo [OK] Da don dep tien trinh cu.
echo.

:: 1. Kiem tra file .env
if exist "backend\.env" goto env_ok
if not exist "backend\.env.example" (
    echo [LOI] Khong tim thay backend\.env hoac backend\.env.example!
    pause
    exit /b 1
)
echo [1/4] Tao file backend\.env tu .env.example ^(cong DB 5433^)...
powershell -NoProfile -Command "$c = Get-Content 'backend\.env.example' -Raw; $c = $c -replace '@localhost:5432/', '@localhost:5433/'; Set-Content 'backend\.env' -Value $c -NoNewline"
if errorlevel 1 (
    echo [LOI] Khong the tao file backend\.env!
    pause
    exit /b 1
)
:env_ok
echo [1/4] Da san sang backend\.env.

:: 2. Khoi dong PostgreSQL
echo [2/4] Dang khoi dong PostgreSQL (Docker)...
docker compose up -d postgres
if errorlevel 1 (
    echo [LOI] Khong the chay PostgreSQL. Hay dam bao Docker Desktop dang mo!
    pause
    exit /b 1
)
echo [OK] PostgreSQL da san sang.
echo.

:: 3. Khoi dong Backend truoc va kiem tra health
echo [3/4] Dang khoi dong Backend (http://localhost:3001)...
if not exist "backend\node_modules" (
    echo [LOI] Chua cai dat backend\node_modules. Hay chay "npm.cmd install" trong thu muc backend!
    pause
    exit /b 1
)
start "SPC Backend" cmd /k "cd /d "%~dp0backend" && npm.cmd run dev"

powershell -NoProfile -Command "$ok=$false; for($i=0; $i -lt 20; $i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3001/health' -TimeoutSec 2; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {}; Start-Sleep -Seconds 1 }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo [LOI] Backend khong phan hoi tai http://localhost:3001/health!
    echo       Hay kiem tra cua so "SPC Backend" de xem chi tiet loi.
    pause
    exit /b 1
)
echo [OK] Backend da chay thanh cong!
echo.

:: 4. Khoi dong Frontend sau khi Backend OK
echo [4/4] Dang khoi dong Frontend (http://localhost:5173)...
if not exist "frontend\node_modules" (
    echo [LOI] Chua cai dat frontend\node_modules. Hay chay "npm.cmd install" trong thu muc frontend!
    pause
    exit /b 1
)
start "SPC Frontend" cmd /k "cd /d "%~dp0frontend" && npm.cmd run dev"

powershell -NoProfile -Command "$ok=$false; for($i=0; $i -lt 25; $i++){ foreach($u in 'http://localhost:5173','http://127.0.0.1:5173'){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 2; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {} }; if($ok){ break }; Start-Sleep -Seconds 1 }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo [LOI] Frontend khong phan hoi tai http://localhost:5173!
    echo       Hay kiem tra cua so "SPC Frontend" de xem chi tiet loi.
    pause
    exit /b 1
)
echo [OK] Frontend da chay thanh cong!
echo.

echo ============================================
echo   TAT CA DICH VU DA SAN SANG!
echo   Web: http://localhost:5173
echo   API: http://localhost:3001/health
echo ============================================
pause

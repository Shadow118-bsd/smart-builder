@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion
cd /d "%~dp0"

set "LOG_DIR=%TEMP%\spc-dev-logs"
if not exist "%LOG_DIR%" mkdir "%LOG_DIR%"
set "BE_LOG=%LOG_DIR%\backend.log"
set "FE_LOG=%LOG_DIR%\frontend.log"

echo ==================================================
echo   SPC HARDWARE STUDIO - FRESH DB + BE + FE
echo ==================================================
echo.

:: [1/6] Kiem tra Docker Desktop (Server Engine)
echo [1/6] Dang kiem tra Docker Desktop...
docker ps >nul 2>&1
if errorlevel 1 (
    echo [LOI - DOCKER] Docker Desktop / Linux Engine chua chay!
    echo               Hay mo Docker Desktop, doi bao "Engine running" roi chay lai file nay.
    pause
    exit /b 1
)
echo [OK] Docker Desktop da san sang.
echo.

:: [2/6] Kill tien trinh Node cu (cong 3001, 5173) va xoa container/volume DB cu (KHONG kill Docker Desktop)
echo [2/6] Dang tat BE/FE cu (cong 3001, 5173) va xoa DB cu...
docker compose down -v --remove-orphans >nul 2>&1
docker rm -f smart-pc-builder-pg smart-pc-builder-db-init smart-pc-builder-api smart-pc-builder-web >nul 2>&1
if exist "backend\docker-compose.yml" (
    pushd backend
    docker compose down -v --remove-orphans >nul 2>&1
    popd
)
powershell -NoProfile -Command "foreach($p in 3001,5173){ Get-NetTCPConnection -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -gt 0 } | ForEach-Object { $proc = Get-Process -Id $_ -ErrorAction SilentlyContinue; if($proc -and $proc.ProcessName -notmatch 'docker|wsl|vpnkit'){ Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } } }"
echo [OK] Da tat tien trinh cu va xoa du lieu DB cu.
echo.

:: [3/6] Kiem tra va tao backend\.env
echo [3/6] Dang kiem tra cau hinh backend\.env...
if not exist "backend\.env" (
    if not exist "backend\.env.example" (
        echo [LOI - ENV] Khong tim thay backend\.env va backend\.env.example!
        pause
        exit /b 1
    )
    powershell -NoProfile -Command "$c = Get-Content 'backend\.env.example' -Raw; $c = $c -replace '@localhost:5432/', '@localhost:5433/'; Set-Content 'backend\.env' -Value $c -NoNewline"
    if errorlevel 1 (
        echo [LOI - ENV] Khong the tao backend\.env tu backend\.env.example!
        pause
        exit /b 1
    )
    echo [OK] Da tao moi backend\.env ^(cong DB 5433^).
) else (
    echo [OK] Da co backend\.env.
)
echo.

:: [4/6] Khoi dong PostgreSQL moi va dong bo schema + seed
echo [4/6] Dang khoi dong PostgreSQL moi (cong 5433)...
docker compose up -d postgres
if errorlevel 1 (
    echo [LOI - DATABASE] Khong the khoi dong container PostgreSQL!
    pause
    exit /b 1
)

powershell -NoProfile -Command "$ok=$false; for($i=0; $i -lt 45; $i++){ $h = docker inspect --format '{{.State.Health.Status}}' smart-pc-builder-pg 2>$null; if($h -eq 'healthy'){ docker exec smart-pc-builder-pg psql -h 127.0.0.1 -U postgres -d smart_pc_builder -tAc 'SELECT 1' > $null 2>&1; if($LASTEXITCODE -eq 0){ $ok=$true; break } }; Start-Sleep -Seconds 1 }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo [LOI - DATABASE] PostgreSQL chua dat trang thai healthy sau 45 giay!
    docker logs --tail 25 smart-pc-builder-pg
    pause
    exit /b 1
)
echo [OK] PostgreSQL moi da san sang.

if not exist "backend\node_modules" (
    echo [LOI - BACKEND] Chua cai backend\node_modules. Hay chay "npm.cmd install" trong thu muc backend!
    pause
    exit /b 1
)

echo      Dang dong bo Prisma schema va seed du lieu mau...
pushd backend
call npx.cmd prisma generate
if errorlevel 1 (
    popd
    echo [LOI - DATABASE/PRISMA] Loi khi chay "npx prisma generate" trong backend!
    pause
    exit /b 1
)
call npx.cmd prisma db push --accept-data-loss
if errorlevel 1 (
    popd
    echo [LOI - DATABASE/PRISMA] Loi khi chay "npx prisma db push" trong backend!
    echo                         Kiem tra lai DATABASE_URL trong backend\.env (mac dinh port 5433).
    pause
    exit /b 1
)
call npm.cmd run db:seed
if errorlevel 1 (
    popd
    echo [LOI - DATABASE/SEED] Loi khi chay "npm run db:seed" trong backend!
    pause
    exit /b 1
)
popd

powershell -NoProfile -Command "$cnt = (docker exec smart-pc-builder-pg psql -h 127.0.0.1 -U postgres -d smart_pc_builder -tAc 'SELECT count(*) FROM users;' 2>$null).Trim(); if([int]$cnt -lt 2){ exit 1 }"
if errorlevel 1 (
    echo [LOI - DATABASE/SEED] Bang users van trong sau khi seed! Hay kiem tra lai DATABASE_URL trong backend\.env.
    pause
    exit /b 1
)
echo [OK] Da tao DB moi, dong bo schema va seed thanh cong.
echo.

:: [5/6] Khoi dong Backend va kiem tra health
echo [5/6] Dang khoi dong Backend (http://localhost:3001)...
if exist "%BE_LOG%" del /f /q "%BE_LOG%" >nul 2>&1
start "SPC Backend" cmd /k "cd /d "%~dp0backend" && powershell -NoProfile -Command \"npm.cmd run dev 2>&1 | Tee-Object -FilePath '%BE_LOG%'\""

powershell -NoProfile -Command "$ok=$false; for($i=0; $i -lt 25; $i++){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3001/health' -TimeoutSec 2; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {}; Start-Sleep -Seconds 1 }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo.
    echo [LOI - BACKEND] Backend KHONG khoi dong duoc tai http://localhost:3001/health!
    echo --- Chi tiet log Backend ---
    if exist "%BE_LOG%" (
        powershell -NoProfile -Command "Get-Content '%BE_LOG%' -Tail 25"
    ) else (
        echo (Chua co log, hay xem cua so "SPC Backend")
    )
    echo ----------------------------
    pause
    exit /b 1
)
echo [OK] Backend da chay thanh cong!
echo.

:: [6/6] Khoi dong Frontend va kiem tra ket noi
echo [6/6] Dang khoi dong Frontend (http://localhost:5173)...
if not exist "frontend\node_modules" (
    echo [LOI - FRONTEND] Chua cai frontend\node_modules. Hay chay "npm.cmd install" trong thu muc frontend!
    pause
    exit /b 1
)
if exist "%FE_LOG%" del /f /q "%FE_LOG%" >nul 2>&1
start "SPC Frontend" cmd /k "cd /d "%~dp0frontend" && powershell -NoProfile -Command \"npm.cmd run dev 2>&1 | Tee-Object -FilePath '%FE_LOG%'\""

powershell -NoProfile -Command "$ok=$false; for($i=0; $i -lt 25; $i++){ foreach($u in 'http://localhost:5173','http://127.0.0.1:5173'){ try { $r=Invoke-WebRequest -UseBasicParsing -Uri $u -TimeoutSec 2; if($r.StatusCode -eq 200){ $ok=$true; break } } catch {} }; if($ok){ break }; Start-Sleep -Seconds 1 }; if(-not $ok){ exit 1 }"
if errorlevel 1 (
    echo.
    echo [LOI - FRONTEND] Frontend KHONG khoi dong duoc tai http://localhost:5173!
    echo --- Chi tiet log Frontend ---
    if exist "%FE_LOG%" (
        powershell -NoProfile -Command "Get-Content '%FE_LOG%' -Tail 25"
    ) else (
        echo (Chua co log, hay xem cua so "SPC Frontend")
    )
    echo -----------------------------
    pause
    exit /b 1
)
echo [OK] Frontend da chay thanh cong!
echo.

echo ==================================================
echo   TAT CA DICH VU DA SAN SANG!
echo   Web: http://localhost:5173
echo   API: http://localhost:3001/health
echo ==================================================
pause

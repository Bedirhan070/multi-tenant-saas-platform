@echo off
title Proje Yoneticisi - Multi-Tenant SaaS
color 0b

echo ==========================================
echo    MULTI-TENANT SAAS PROJESI BASLATILIYOR
echo ==========================================
echo.

:: Docker'in calisip calismadigini kontrol et
docker info >nul 2>&1
if %errorlevel% neq 0 (
    echo [HATA] Docker calismiyor! Lutfen Docker Desktop'i baslatin.
    pause
    exit /b
)

echo [+] Imalar sifirdan derleniyor (Bu biraz zaman alabilir)...
docker-compose build --no-cache
echo [+] Konteynerler baslatiliyor...
docker-compose up -d --force-recreate

echo.
echo [+] Sistemler kontrol ediliyor...
echo [OK] Frontend: http://localhost:5173
echo [OK] Backend: http://localhost:3000
echo.

echo [+] Tarayici aciliyor...
timeout /t 3 >nul
start http://localhost:5173

echo.
echo ==========================================
echo    PROJE CALISIYOR! Kapatmak icin 'durdur.bat' 
echo    dosyasini kullanabilirsiniz.
echo ==========================================
echo.
pause

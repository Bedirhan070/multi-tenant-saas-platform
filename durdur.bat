@echo off
title Proje Yoneticisi - Multi-Tenant SaaS
color 0c

echo ==========================================
echo    MULTI-TENANT SAAS PROJESI DURDURULUYOR
echo ==========================================
echo.

echo [+] Docker konteynerleri durduruluyor...
docker-compose down

echo.
echo [+] Sistem durduruldu.
echo.
echo ==========================================
pause

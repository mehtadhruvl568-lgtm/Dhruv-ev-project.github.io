@echo off
setlocal
title ElectroRoute - Kolkata EV Planning
cd /d "%~dp0"
where py >nul 2>nul
if not errorlevel 1 (
    py -3 app.py
    goto done
)
where python >nul 2>nul
if not errorlevel 1 (
    python app.py
    goto done
)
echo Python 3 is required. See START_HERE.txt for the browser-only option.
pause
exit /b 1
:done
if errorlevel 1 pause

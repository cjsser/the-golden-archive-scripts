@echo off
cd /d "%~dp0"
echo THE GOLDEN ARCHIVE / BALLON D'OR
echo.
echo Starting the local exhibition at http://127.0.0.1:8765
echo Keep this window open while using the exhibition.
echo Press Ctrl+C to stop the server.
echo.
python launcher.py
pause

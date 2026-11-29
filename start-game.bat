@echo off
rem Hirameki Ryouri (web version): starts the game server and opens it in your browser.
rem Closing this window stops the game server.
cd /d "%~dp0"
set "PATH=%LOCALAPPDATA%\Programs\node-portable\node-v26.13.1-win-x64;%PATH%"
if not exist node_modules call npm install
call npx vite --host --open
pause

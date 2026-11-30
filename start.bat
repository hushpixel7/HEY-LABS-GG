@echo off
setlocal enabledelayedexpansion

where node >nul 2>nul
if errorlevel 1 (
  echo Error: Node.js is not installed. Download Node.js 20+ from https://nodejs.org/
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo Created .env from .env.example.
  echo Get a free Gemini API key at https://aistudio.google.com/apikey
  echo Open .env in Notepad, replace MY_GEMINI_API_KEY with your key, save, and double-click start.bat again.
  pause
  exit /b 0
)

findstr /C:"MY_GEMINI_API_KEY" ".env" >nul
if not errorlevel 1 (
  echo Please replace MY_GEMINI_API_KEY inside .env with your Gemini API key first.
  echo Get a free key at https://aistudio.google.com/apikey
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing HEY LABS dependencies...
  call npm install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

echo Launching HEY LABS Desktop App at http://localhost:3000 ...

set "APP_CMD="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  set "APP_CMD=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
) else if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" (
  set "APP_CMD=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
) else if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  set "APP_CMD=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
) else if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" (
  set "APP_CMD=%LocalAppData%\Google\Chrome\Application\chrome.exe"
)

if defined APP_CMD (
  start "" cmd /c "timeout /t 3 /nobreak >nul && start "" "!APP_CMD!" --app=http://localhost:3000"
) else (
  start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
)

call npm run dev
pause

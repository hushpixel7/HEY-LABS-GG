#!/usr/bin/env bash
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is not installed. Download Node.js 20+ from https://nodejs.org/"
  read -p "Press Enter to close..."
  exit 1
fi

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "Created .env from .env.example."
  echo "Get a free Gemini API key at https://aistudio.google.com/apikey"
  echo "Open .env in TextEdit, paste your GEMINI_API_KEY, save, and double-click Start-HEY-LABS.command again."
  read -p "Press Enter to close..."
  exit 0
fi

if grep -q 'MY_GEMINI_API_KEY' .env; then
  echo "Please replace MY_GEMINI_API_KEY inside .env with your Gemini API key first."
  read -p "Press Enter to close..."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing HEY LABS dependencies..."
  npm install
fi

echo "Launching HEY LABS Desktop App at http://localhost:3000 ..."
(
  sleep 3
  if [ -d "/Applications/Google Chrome.app" ]; then
    open -na "Google Chrome" --args --app="http://localhost:3000"
  elif [ -d "/Applications/Microsoft Edge.app" ]; then
    open -na "Microsoft Edge" --args --app="http://localhost:3000"
  else
    open "http://localhost:3000"
  fi
) &

npm run dev

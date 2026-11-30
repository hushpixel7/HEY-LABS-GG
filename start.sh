#!/usr/bin/env bash
set -e

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is not installed. Download Node.js 20+ from https://nodejs.org/"
  exit 1
fi

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "Created .env from .env.example."
  echo "Get a free Gemini API key at https://aistudio.google.com/apikey"
  echo "Open .env, replace MY_GEMINI_API_KEY with your key, then run ./start.sh again."
  exit 0
fi

if grep -q 'MY_GEMINI_API_KEY' .env; then
  echo "Please replace MY_GEMINI_API_KEY inside .env with your Gemini API key first."
  echo "Get a free key at https://aistudio.google.com/apikey"
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing HEY LABS dependencies..."
  npm install
fi

echo "Launching HEY LABS at http://localhost:3000 ..."
(
  sleep 3
  if command -v open >/dev/null 2>&1; then
    open "http://localhost:3000"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:3000" >/dev/null 2>&1 &
  fi
) &

npm run dev

#!/bin/bash
# Double-click launcher for macOS (rename to start.command) and Linux.
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js was not found. Install the LTS version from https://nodejs.org and run this again."
  read -r -p "Press Enter to close"; exit 1
fi
if [ ! -f node_modules/electron/package.json ]; then
  echo "First run: installing Prisma Quantum. This takes a minute or two..."
  npm install || { echo "Installation failed."; read -r -p "Press Enter to close"; exit 1; }
fi
if [ ! -e node_modules/electron/path.txt ]; then
  echo "Downloading the Electron runtime (first run only)..."
  node node_modules/electron/install.js || { echo "Download failed."; read -r -p "Press Enter to close"; exit 1; }
fi
nohup npx electron . >/dev/null 2>&1 &

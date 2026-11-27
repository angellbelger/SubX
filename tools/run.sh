#!/bin/bash
# usage: tools/run.sh '<steps json>'
cd /home/claude/cubeforge
CF_USERDATA=${CF_USERDATA:-/tmp/cfdata} CF_SMOKE=$PWD/tools/smoke.js CF_STEPS="$1" timeout ${T:-120} xvfb-run -a -s "-screen 0 1600x1000x24" npx electron . --no-sandbox --ignore-gpu-blocklist --enable-unsafe-swiftshader --use-angle=swiftshader 2>&1 | grep -v "dbus\|Fontconfig\|gpu_\|GPU\|viz_main\|ERROR:bus\|NODE_OPTION\|sandbox"

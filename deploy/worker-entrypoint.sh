#!/bin/sh
set -e

if [ "$BROWSER_HEADLESS" != "true" ]; then
  export DISPLAY="${DISPLAY:-:99}"
  echo "[worker] starting Xvfb on DISPLAY=$DISPLAY"
  Xvfb "$DISPLAY" -screen 0 1366x768x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
fi

exec node dist/index.js

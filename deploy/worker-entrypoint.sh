#!/bin/sh
set -e

if [ "$BROWSER_HEADLESS" != "true" ]; then
  export DISPLAY="${DISPLAY:-:99}"
  # Container restarts keep /tmp, so stale X locks/sockets from the previous
  # run make Xvfb exit with "Server is already active for display 99".
  display_num="${DISPLAY#:}"
  display_num="${display_num%%.*}"
  rm -f "/tmp/.X${display_num}-lock" "/tmp/.X11-unix/X${display_num}"
  echo "[worker] starting Xvfb on DISPLAY=$DISPLAY"
  Xvfb "$DISPLAY" -screen 0 1366x768x24 -nolisten tcp >/tmp/xvfb.log 2>&1 &
  # Wait briefly for the virtual display socket before starting Chromium.
  i=0
  while [ "$i" -lt 25 ]; do
    [ -S "/tmp/.X11-unix/X${display_num}" ] && break
    sleep 0.2
    i=$((i + 1))
  done
fi

exec node dist/index.js

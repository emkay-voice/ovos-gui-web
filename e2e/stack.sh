#!/usr/bin/env bash
# Starts ovos-messagebus and ovos-gui for the end-to-end test. `gui1` (the default): ovos-gui 1.6 with
# ovos-gui-plugin-visage, and waits for the adapter's port 18182. `legacy`: ovos-gui 1.5, waits for its GUI port 18181.
set -euo pipefail
mode="${1:-gui1}"
mkdir -p ~/.config/mycroft
if [ "$mode" = gui1 ]; then cp "$(dirname "$0")/mycroft.conf" ~/.config/mycroft/mycroft.conf; port=18182; else port=18181; fi
ovos-messagebus > /tmp/ovos-bus.log 2>&1 &
sleep 3
ovos-gui-service > /tmp/ovos-gui.log 2>&1 &
for _ in $(seq 60); do
  if (echo > /dev/tcp/127.0.0.1/$port) 2>/dev/null; then echo "ovos-gui ($mode) is up on $port"; exit 0; fi
  sleep 1
done
echo "ovos-gui ($mode) did not start"; cat /tmp/ovos-gui.log; exit 1

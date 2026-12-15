#!/usr/bin/env bash
# Starts ovos-messagebus and ovos-gui (with ovos-gui-plugin-visage) for the end-to-end test and waits for the adapter.
set -euo pipefail
mkdir -p ~/.config/mycroft
cp "$(dirname "$0")/mycroft.conf" ~/.config/mycroft/mycroft.conf
ovos-messagebus > /tmp/ovos-bus.log 2>&1 &
sleep 3
ovos-gui-service > /tmp/ovos-gui.log 2>&1 &
for _ in $(seq 60); do
  if (echo > /dev/tcp/127.0.0.1/18182) 2>/dev/null; then echo "GUI-1 adapter is up"; exit 0; fi
  sleep 1
done
echo "the GUI-1 adapter did not start"; cat /tmp/ovos-gui.log; exit 1

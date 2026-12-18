# ovos-gui-web – the control panel's Screen page

`pip install` this beside the OVOS control panel on a device whose screen is ovos-gui-web, and the panel has a
**Screen** page: the face, speech bubbles, screensavers and when the face sleeps at night.

The package holds only the page (`controlpanel.json`). ovos-gui-web answers it on the bus itself
(`ovos.screen.settings.get` / `.set`) and keeps the settings in the browser on the device.

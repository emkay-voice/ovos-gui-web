"""ovos-gui-web's own page in the OVOS control panel: how the screen looks – the face, speech bubbles,
screensavers and when it sleeps at night (controlpanel.json).

There is no code here: ovos-gui-web keeps the settings in the browser on the device and answers the page itself on
the bus (``ovos.screen.settings.get`` / ``.set``), so any OVOS whose screen is ovos-gui-web has the page. This package
only lets the panel find it.
"""

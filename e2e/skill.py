"""The skill side of the end-to-end test: OVOS' own GUIInterface and bus status messages, as a skill and the
listener and audio services send them. It shows a few templates, drives the face, asks a SYSTEM_confirm question
and waits for the answer the client sends back (gui.interaction). Prints one JSON line per step for the runner."""
import json
import sys
import time

from ovos_bus_client import MessageBusClient, Message
from ovos_bus_client.apis.gui import GUIInterface

SKILL = "ovos-skill-e2e.andlo"
PIXEL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="


def say(step, **extra):
    print(json.dumps({"step": step, **extra}), flush=True)


bus = MessageBusClient()
bus.run_in_thread()
bus.connected_event.wait(10)
answers = []
mic = []
# GUI-1: the adapter emits gui.interaction. Legacy: ovos-gui emits <skill_id>.<event> with the parameters.
bus.on("gui.interaction", lambda m: answers.append(m.data))
bus.on(f"{SKILL}.confirm", lambda m: answers.append({"namespace": SKILL, "event": "confirm", "data": m.data}))
bus.on("mycroft.mic.listen", lambda m: mic.append(True))
gui = GUIInterface(SKILL, bus=bus, config={"enabled": True})
hold = float(sys.argv[1]) if len(sys.argv) > 1 else 2.0

say("ready")
time.sleep(hold)
say("tapped", mic=bool(mic))

bus.emit(Message("recognizer_loop:record_begin"))
say("listening")
time.sleep(hold)
bus.emit(Message("recognizer_loop:record_end"))
bus.emit(Message("recognizer_loop:utterance", {"utterances": ["show me a test"]}))
say("thinking")
time.sleep(hold)

gui.show_text("Hello from a real OVOS bus", title="ovos-gui-web")
say("text")
time.sleep(hold)

bus.emit(Message("speak", {"utterance": "Here is a list."}))
bus.emit(Message("recognizer_loop:audio_output_start"))
bus.emit(Message("enclosure.mouth.viseme_list", {"start": time.time(), "visemes": [["0", 0.3], ["2", 0.6], ["4", 0.9]] * 4}))
gui["title"] = "Shopping"
gui["items"] = [{"title": "Eggs", "subtitle": "A dozen", "image": PIXEL}, {"title": "Flour"}, {"title": "Milk"}]
gui.show_page("SYSTEM_list")
say("list")
time.sleep(hold)
bus.emit(Message("recognizer_loop:audio_output_end"))

gui.clear()
time.sleep(0.5)   # ovos-gui handles the clear on its own thread; let it land before the next page
gui["question"] = "Did the test work?"
gui.show_page("SYSTEM_confirm")
say("confirm")
deadline = time.time() + 30
while not answers and time.time() < deadline:
    time.sleep(0.1)
say("answer", data=answers[0] if answers else None)

gui.release()
say("released")
time.sleep(hold)
bus.close()

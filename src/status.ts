/**
 * The status topics the face follows, by their gui-1.md 5.3 names, with the legacy bus names as aliases (as
 * ovos-gui-visage lib/status_topics.dart).
 */
export type Role =
  | 'listenStart'
  | 'listenEnd'
  | 'thinkStart'
  | 'thinkEnd'
  | 'failed'
  | 'speakStart'
  | 'speakEnd'
  | 'visemes'
  | 'sleep'
  | 'awoken'
  | 'expression'
  | 'unmatched'
  | 'stopped'
  | 'dark';

const SPEC: Record<string, Role> = {
  'ovos.listener.wakeword': 'listenStart',
  'ovos.listener.record.started': 'listenStart',
  'ovos.listener.record.ended': 'listenEnd',
  'ovos.stt.failed': 'failed',
  'ovos.utterance.handle': 'thinkStart',
  'ovos.intent.handler.start': 'thinkStart',
  'ovos.intent.handler.complete': 'thinkEnd',
  'ovos.intent.handler.error': 'failed',
  // nothing could answer: thinking ends, and the face is sad for a moment
  'ovos.intent.unmatched': 'unmatched',
  // …or OVOS' "I don't understand" skill took it (as on most devices, Emkay too)
  'ovos.skills.fallback.ovos-skill-fallback-unknown.openvoiceos.start': 'unmatched',
  'ovos.skills.fallback.skill-ovos-fallback-unknown.openvoiceos.start': 'unmatched',
  'ovos.utterance.handled': 'thinkEnd',
  'ovos.utterance.speak': 'thinkEnd',
  'ovos.audio.output.started': 'speakStart',
  'ovos.audio.output.ended': 'speakEnd',
  'ovos.audio.output.visemes': 'visemes',
  'ovos.listener.sleep': 'sleep',
  'ovos.listener.awoken': 'awoken',
  // A skill asks the face for an expression: data.name, optional data.seconds (visage's face_remote.dart).
  'ovos.face.expression': 'expression',
  // "stop" (or a stop button): what was said and shown goes, even when the audio never says it ended
  'ovos.stop': 'stopped',
  'ovos.audio.stop': 'stopped',
  // the room is dark (a light sensor, or the host's idea of night): a resting face falls asleep; data.dark false wakes it
  'ovos.face.dark': 'dark',
};

const LEGACY: Record<string, string> = {
  'recognizer_loop:wakeword': 'ovos.listener.wakeword',
  'recognizer_loop:record_begin': 'ovos.listener.record.started',
  'recognizer_loop:record_end': 'ovos.listener.record.ended',
  'recognizer_loop:speech.recognition.unknown': 'ovos.stt.failed',
  'recognizer_loop:utterance': 'ovos.utterance.handle',
  'mycroft.skill.handler.start': 'ovos.intent.handler.start',
  'mycroft.skill.handler.complete': 'ovos.intent.handler.complete',
  'mycroft.skill.handler.error': 'ovos.intent.handler.error',
  complete_intent_failure: 'ovos.intent.unmatched',
  speak: 'ovos.utterance.speak',
  'recognizer_loop:audio_output_start': 'ovos.audio.output.started',
  'recognizer_loop:audio_output_end': 'ovos.audio.output.ended',
  'enclosure.mouth.viseme_list': 'ovos.audio.output.visemes',
  'recognizer_loop:sleep': 'ovos.listener.sleep',
  'mycroft.awoken': 'ovos.listener.awoken',
  'visage.face.expression': 'ovos.face.expression',
  'mycroft.stop': 'ovos.stop',
  'mycroft.audio.speech.stop': 'ovos.stop',
};

export const statusRole = (topic: string): Role | undefined => SPEC[LEGACY[topic] ?? topic];

/** A bus topic by its spec name: a legacy name ("speak", "recognizer_loop:utterance") becomes the ovos.* one. */
export const specName = (topic: string): string => LEGACY[topic] ?? topic;

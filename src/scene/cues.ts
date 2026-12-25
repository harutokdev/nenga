/**
 * Every moment of the piece, in seconds after the tap. The picture and the music share these
 * numbers: tools/build_audio.py reads this file, so rebuild the audio after changing one.
 *
 * The melody starts at `downbeat` and runs at one beat per `BEAT` seconds; from there on the
 * cues sit on beats.
 */
export const BEAT = 0.56;

export const CUE = {
  untie: 0.1,
  untied: 1.15,
  open: 0.95,
  opened: 2.9,
  sunrise: 3.6,
  flash: 5.1,
  daybreak: 5.4,
  downbeat: 5.6,
  cranes: 6.35,
  sunUp: 6.5,
  sheep: 6.72, // beat 3
  bloom: 6.72,
  day: 7.15,
  lamb: 7.28, // beat 4
  ramHop: 7.84, // bar 2
  lambHop: 8.4,
  lambHopAgain: 8.96,
  bloomed: 8.9,
  settled: 10.2,
  message: 10.08, // bar 3
  bow: 12.32,
  greeting: 12.6,
  signature: 14.0,
  bowEnd: 14.3,
  seal: 14.56, // bar 5: the second phrase begins
  end: 15.4,
  outro: 23.5,
} as const;

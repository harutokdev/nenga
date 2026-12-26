/**
 * Every moment of the reply, in seconds after the tap. The picture and the music share these
 * numbers: tools/build_reply_audio.py reads this file, so rebuild the audio after changing one.
 *
 * The melody starts at `downbeat` and runs at one beat per `BEAT` seconds. Its last chord falls on
 * `end`, when the writing is complete: nobody has to wait for the music.
 */
export const BEAT = 0.54;

export const CUE = {
  gust: 0.1,
  gather: 0.2, // a cloud gathers under the sheep
  lift: 0.7,
  downbeat: 1.2,
  arrive: 3.3,
  turn: 3.36, // beat 4: the kite turns round
  turned: 4.3,
  bloom: 3.9, // beat 5
  settled: 5.0,
  message: 4.98, // beat 7
  greeting: 7.68, // beat 12
  bow: 7.4,
  signature: 8.76, // beat 14
  bowEnd: 9.2,
  seal: 9.3, // beat 15
  end: 9.84, // beat 16: the last chord
  outro: 13.0,
} as const;

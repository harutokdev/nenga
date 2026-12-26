"""Synthesise the soundtrack of the reply: wind, paper, koto, a bamboo flute, small drums and bells.

    python tools/build_reply_audio.py [reply.wav]          (needs numpy, scipy and ffmpeg)

The card plays both phrases of 「一月一日」(1893, Ue Sanemichi, public domain): one asks, one comes home.
The reply is the answer, so it plays the second phrase, in a brighter setting. Its last chord falls on
the cue `end`, when the letter is complete; after that it only rings out.
All timings come from src/scene/reply/cues.ts, so picture and sound cannot drift apart.
"""
import sys

import numpy as np

from instruments import (SR, Mix, band, collar, flap, hz, koto, master, read_cues, rng, suzu, sweep, taiko, time, tsuzumi)

CUE, BEAT = read_cues("src/scene/reply/cues.ts")
LENGTH = CUE["outro"]

# (note, beats). The answer; while its last note is held, a run climbs home to the final chord.
ANSWER = (("A4", 2), ("B4", 1), ("A4", 1), ("F#4", 1.5), ("E4", 0.5), ("D4", 1), ("D4", 1), ("E4", 1), ("E4", 1), ("F#4", 1.5), ("E4", 0.5), ("D4", 1.5))
CLOSING = (("A4", 0.5), ("B4", 0.5), ("D5", 0.5), ("E5", 0.5), ("F#5", 0.5))
MELODY = ANSWER + CLOSING
LAST = 16
D_BAR = ("D3", "A3", "D4", "F#4", "A4", "F#4", "D4", "A3")
TURN_BAR = ("D3", "A3", "D4", "F#4", "B2", "F#3", "B3", "D4")
RISE_BAR = ("E3", "B3", "E4", "G4", "A2", "E3", "A3", "C#4")
HOME_BAR = ("D3", "A3", "G3", "B3", "A2", "E3", "A3", "C#4")
HARMONY = (D_BAR, TURN_BAR, RISE_BAR, HOME_BAR)


def when(beat: float) -> float:
    """Beats to seconds."""
    return CUE["downbeat"] + BEAT * beat


def flute(name: str, seconds: float, velocity: float = 1.0) -> np.ndarray:
    """Shinobue, the bamboo flute of festivals: a soft tone that blooms, with a little breath around it."""
    t = time(seconds + 0.35)
    f = hz(name)
    bloom = 1 - np.exp(-t / 0.3)
    glide = 1 - 0.018 * np.exp(-t / 0.035)
    vibrato = 1 + 0.0045 * bloom * np.sin(2 * np.pi * 5.1 * t + 0.6)
    phase = 2 * np.pi * np.cumsum(f * glide * vibrato) / SR
    tone = sum(a * np.sin(n * phase) for n, a in ((1, 1.0), (2, 0.3 * velocity), (3, 0.12 * velocity), (4, 0.035)))
    breath = band(rng.standard_normal(len(t)), f * 0.9, min(9000, f * 3.2)) * (0.05 + 0.16 * np.exp(-t / 0.05))
    envelope = (1 - np.exp(-t / 0.045)) * (0.82 + 0.18 * bloom) * np.clip((seconds + 0.3 - t) / 0.3, 0, 1) ** 1.5
    return (tone + breath) * envelope * velocity * 0.2


def flutter(seconds: float, start: float, stop: float, rate: float) -> np.ndarray:
    """Taut paper humming in the wind."""
    t = time(seconds)
    wobble = np.cumsum(rate * (1 + 0.25 * np.sin(2 * np.pi * 1.3 * t))) / SR
    beats = np.clip(np.sin(2 * np.pi * wobble), 0, 1) ** 2.5
    return sweep(seconds, start, stop, lambda k: np.sin(np.pi * k) ** 0.8) * beats[: len(t)]


def flight(mix: Mix) -> None:
    mix.part("wind")
    up = CUE["arrive"] - CUE["lift"]
    mix.add(sweep(0.8, 380, 900, lambda k: np.sin(np.pi * k) ** 1.5), CUE["gust"], 0.22, -0.3, 0.3)
    mix.add(sweep(up + 0.4, 420, 1500, lambda k: np.sin(np.pi * k ** 0.8) ** 1.3), CUE["lift"], 0.20, 0.1, 0.35)
    mix.add(flutter(up + 0.3, 700, 1500, 13), CUE["lift"] - 0.1, 0.13, 0.05, 0.2)
    # The two clouds right in front of the camera.
    for at, pan in ((1.85, -0.35), (2.3, 0.3)):
        mix.add(sweep(0.7, 1100, 420, lambda k: np.sin(np.pi * k) ** 2), at, 0.20, pan, 0.4)
    # The little cloud pops up under the sheep.
    mix.add(tsuzumi(150, 0.12, 0.35), CUE["gather"] + 0.12, 0.20, 0.0, 0.3)
    mix.part("rise")
    run = ("A3", "B3", "D4", "E4", "F#4", "A4", "B4", "D5", "E5", "F#5")
    for i, name in enumerate(run):
        at = 0.3 + (CUE["downbeat"] - 0.3) * (i / len(run)) ** 0.9
        mix.add(koto(name, 0.45 + i * 0.035), at, 0.34, -0.35 + i * 0.08, 0.5)


def turning(mix: Mix) -> None:
    mix.part("paper")
    long = CUE["turned"] - CUE["turn"]
    mix.add(sweep(long + 0.1, 500, 2300, lambda k: k ** 1.4 * (1 - k) ** 0.45 * 1.7), CUE["turn"], 0.26, 0.0, 0.35)
    mix.add(flap(0.13, 620), CUE["turned"] - 0.05, 0.32, 0.0, 0.35)
    mix.add(flap(0.08, 1500), CUE["turned"] - 0.03, 0.15, 0.2, 0.35)
    mix.part("sparkle")
    mix.add(suzu(64, 0.26, 0.3), CUE["bloom"], 0.28, 0.15, 0.6)
    for i, name in enumerate(("D5", "F#5", "A5", "B5", "D6")):
        mix.add(koto(name, 0.5), CUE["bloom"] + 0.05 + i * 0.07, 0.16, -0.3 + i * 0.15, 0.6)


def tune(mix: Mix) -> None:
    beat = 0.0
    for index, (name, length) in enumerate(MELODY):
        closing = index >= len(ANSWER)
        accent = 1.0 if beat % 4 == 0 else 0.86
        if closing:
            accent = 0.7 + 0.06 * (index - len(ANSWER))
        at = when(beat)
        octave = int(name[-1])
        mix.part("melody")
        mix.add(koto(name, 0.95 * accent, round(length * BEAT + 1.1, 2)), at, 0.95, 0.06, 0.32)
        mix.add(koto(f"{name[:-1]}{octave + 1}", 0.55 * accent), at + 0.012, 0.22 if closing else 0.34, 0.3, 0.45)
        mix.add(koto(f"{name[:-1]}{octave - 1}", 0.55 * accent), at + 0.006, 0.14, -0.12, 0.3)
        if length == 2:
            # Fill the long note the way koto players do, with a quick turn an octave up.
            for k, (extra, v) in enumerate((("D5", 0.4), ("E5", 0.38), ("F#5", 0.42))):
                mix.add(koto(extra, v), when(beat + length / 2 + k / 3), 0.24, 0.35, 0.5)
        mix.part("flute")
        above = name if closing else f"{name[:-1]}{octave + 1}"
        mix.add(flute(above, length * BEAT - 0.04), at, 0.42, -0.18, 0.55)
        beat += length


def ending(mix: Mix) -> None:
    """The last chord: letter, tune and gold leaf all arrive together."""
    mix.part("ending")
    end = CUE["end"]
    chord = ("D3", "A3", "D4", "F#4", "A4", "D5", "F#5", "A5")
    for k, name in enumerate(chord):
        mix.add(koto(name, 0.62), end - 0.03 * (len(chord) - 1 - k), 0.42, -0.4 + k * 0.1, 0.5)
    mix.add(koto("D5", 0.95, 2.6), end, 0.85, 0.06, 0.4)
    mix.add(flute("D6", 1.5, 0.9), end, 0.36, -0.18, 0.6)
    mix.add(taiko(), end, 0.42, 0.0, 0.3)
    mix.add(suzu(70, 0.3, 0.4), end + 0.02, 0.30, 0.15, 0.6)
    for i, name in enumerate(("D6", "A5", "F#5", "D5")):
        mix.add(koto(name, 0.34), end + BEAT * (1 + i * 0.5), 0.20, 0.3 - i * 0.15, 0.6)


def accompaniment(mix: Mix) -> None:
    mix.part("accompaniment")
    for bar, notes in enumerate(HARMONY):
        for i, name in enumerate(notes):
            mix.add(koto(name, 0.52 if i % 2 == 0 else 0.42), when(bar * 4 + i * 0.5), 0.22, -0.42 + 0.06 * i, 0.32)
        for half in (0, 4):
            root = notes[half]
            low = root[:-1] + str(max(2, int(root[-1]) - 1))
            # Without its upper partials: the fifth one would cover the tune.
            mix.add(band(koto(low, 0.75, 3.2), 50, 260), when(bar * 4 + half * 0.5), 0.26, 0.0, 0.2)


def rhythm(mix: Mix) -> None:
    mix.part("rhythm")
    mix.add(taiko(), CUE["downbeat"], 0.34, 0.0, 0.25)
    for bar in range(len(HARMONY)):
        mix.add(suzu(22, 0.05, 0.12), when(bar * 4), 0.12, 0.4, 0.4)
        mix.add(tsuzumi(222), when(bar * 4 + 1), 0.17, -0.3, 0.35)
        if bar < len(HARMONY) - 1:
            mix.add(tsuzumi(222), when(bar * 4 + 3), 0.14, -0.3, 0.35)
            mix.add(tsuzumi(270, 0.1), when(bar * 4 + 3.5), 0.09, -0.3, 0.35)


def animals(mix: Mix) -> None:
    mix.part("effects")
    # The bells ring when the hops of reply-world.ts land.
    ram = (0.72, CUE["turn"] + 1.0, CUE["bow"] + 0.35, CUE["end"] + 0.5)
    lamb = (0.78, CUE["turn"] + 0.74, CUE["turn"] + 1.26, CUE["bow"] + 0.55, CUE["end"] + 0.56)
    for hops, pitch, pan in ((ram, 2340, -0.22), (lamb, 3050, 0.27)):
        for at in hops:
            mix.add(collar(pitch), at, 0.13, pan, 0.4)
    line = (CUE["greeting"] - CUE["message"]) / 3
    for i in range(3):
        mix.add(sweep(line, 2100, 1300, lambda k: np.sin(np.pi * k) * (0.55 + 0.45 * np.sin(k * 31))), CUE["message"] + i * line, 0.035, 0.1, 0.15)
    mix.add(tsuzumi(176, 0.13, 0.1), CUE["seal"], 0.40, -0.3, 0.3)


def main() -> None:
    mix = Mix(LENGTH)
    for part in (flight, turning, tune, ending, accompaniment, rhythm, animals):
        part(mix)
    master(mix, (CUE["downbeat"], CUE["end"]), (CUE["message"], CUE["seal"]), "reply", *sys.argv[1:])


if __name__ == "__main__":
    main()

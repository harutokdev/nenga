"""Synthesise the soundtrack of the card: temple bell, paper, koto, small drums and bells.

    python tools/build_audio.py [nenga.wav]          (needs numpy, scipy and ffmpeg)

The tune is 「一月一日」(1893) by 上真行 (Ue Sanemichi, 1851-1937), long in the public domain.
All timings come from src/scene/cues.ts, so picture and sound cannot drift apart.
"""
import sys

import numpy as np

from instruments import Mix, bell, collar, flap, koto, master, read_cues, sho, suzu, sweep, taiko, tsuzumi

CUE, BEAT = read_cues("src/scene/cues.ts")
LENGTH = 27.0


def opening(mix: Mix) -> None:
    mix.part("bell")
    mix.add(bell(), 0.03, 0.40, 0.0, 0.5)
    mix.part("paper")
    mix.add(sweep(1.15, 1400, 5200, lambda k: k ** 1.3 * (1 - k) ** 0.5 * 1.6), CUE["untie"], 0.16, 0.0, 0.25)
    mix.add(sweep(1.5, 380, 1500, lambda k: np.sin(np.pi * k) ** 1.6), CUE["open"] + 0.15, 0.20, 0.0, 0.3)
    for i, at in enumerate((2.12, 2.22, 2.34, 2.43, 2.55, 2.66, 2.79)):
        mix.add(flap(0.1, 700 + i * 130), at, 0.17, (-1) ** i * 0.35, 0.3)
    mix.part("night")
    for name, at, v in (("D3", 1.45, 0.5), ("A3", 1.72, 0.5), ("D4", 1.97, 0.55), ("E4", 2.2, 0.55), ("A4", 2.42, 0.6), ("B4", 2.62, 0.6)):
        mix.add(koto(name, v), at, 0.42, -0.25, 0.45)
    mix.add(koto("D4", 0.7), CUE["opened"], 0.42, -0.2, 0.5)
    mix.add(koto("D5", 0.7), CUE["opened"] + 0.012, 0.42, 0.2, 0.5)


def night(mix: Mix) -> None:
    """The tune is hinted at before daybreak, slowly and an octave of silence apart."""
    for name, at, v in (("A4", 3.5, 0.55), ("B4", 4.06, 0.5), ("A4", 4.48, 0.55)):
        mix.add(koto(name, v), at, 0.46, 0.1, 0.6)
    mix.add(sho(("A4", "B4", "D5", "E5", "F#5", "A5"), 4.4, 2.0, 1.7), 3.2, 0.85, 0.0, 0.7)
    run = ("D4", "E4", "F#4", "A4", "B4", "D5", "E5", "F#5", "A5", "B5", "D6")
    for i, name in enumerate(run):
        at = CUE["flash"] - 0.06 + (CUE["downbeat"] - CUE["flash"]) * (i / len(run)) ** 0.86
        mix.add(koto(name, 0.55 + i * 0.03), at, 0.34, -0.4 + i * 0.08, 0.5)
    mix.add(suzu(70, 0.28, 0.32), CUE["flash"] - 0.05, 0.34, 0.15, 0.6)


# Melody as (note, beats). Phrase one asks, phrase two answers and comes home.
PHRASE_ONE = (("A4", 2), ("B4", 1), ("A4", 1), ("F#4", 1.5), ("E4", 0.5), ("D4", 1), ("D4", 1), ("E4", 1), ("E4", 1), ("A4", 1.5), ("G4", 0.5), ("F#4", 4))
PHRASE_TWO = (("A4", 2), ("B4", 1), ("A4", 1), ("F#4", 1.5), ("E4", 0.5), ("D4", 1), ("D4", 1), ("E4", 1), ("E4", 1), ("F#4", 1.5), ("E4", 0.5), ("D4", 4))
D_BAR = ("D3", "A3", "D4", "F#4", "A4", "F#4", "D4", "A3")
A_BAR = ("A2", "E3", "A3", "C#4", "E4", "C#4", "A3", "E3")
HARMONY = (D_BAR, D_BAR, A_BAR, D_BAR) * 2


def when(beat: float) -> float:
    """Beats to seconds, easing into the last bar."""
    slow = max(0.0, beat - 26)
    return CUE["downbeat"] + BEAT * (beat + slow * slow * 0.028)


def tune(mix: Mix) -> None:
    mix.part("melody")
    beat = 0.0
    for index, (name, length) in enumerate(PHRASE_ONE + PHRASE_TWO):
        second = index >= len(PHRASE_ONE)
        accent = 1.0 if beat % 4 == 0 else 0.86
        # Each string is damped soon after the next one sounds, so the tune stays legible.
        ring = round(length * BEAT + 1.1, 2) if length < 4 else None
        mix.add(koto(name, 0.95 * accent, ring), when(beat), 1.0, 0.06, 0.32)
        lower = name[:-1] + str(int(name[-1]) - 1)
        upper = name[:-1] + str(int(name[-1]) + 1)
        mix.add(koto(lower, 0.6 * accent), when(beat) + 0.006, 0.16, -0.12, 0.3)
        mix.add(koto(upper, 0.55 * accent), when(beat) + 0.012, 0.30 if second else 0.13, 0.3, 0.45)
        if length == 2:
            # Fill the long note the way koto players do, with a quick turn an octave up.
            for k, (extra, v) in enumerate((("D5", 0.4), ("E5", 0.38), ("F#5", 0.42))):
                mix.add(koto(extra, v), when(beat + 1 + k / 3), 0.26, 0.35, 0.5)
        beat += length
    mix.part("accompaniment")
    for bar, notes in enumerate(HARMONY):
        last = bar == len(HARMONY) - 1
        for i, name in enumerate(notes[:5] if last else notes):
            soft = 0.5 if i % 2 == 0 else 0.4
            mix.add(koto(name, soft), when(bar * 4 + i * 0.5), 0.30, -0.42 + 0.06 * i, 0.32)
        mix.add(koto("D2" if notes is D_BAR else "A2", 0.8, 3.5), when(bar * 4), 0.24, 0.0, 0.2)
        if not last:
            mix.add(koto("A2" if notes is D_BAR else "E2", 0.65, 3.0), when(bar * 4 + 2), 0.17, 0.0, 0.2)
    for k, name in enumerate(("D3", "A3", "D4", "F#4", "A4", "D5", "F#5", "A5", "D6")):
        mix.add(koto(name, 0.6), when(30) + k * 0.075, 0.32, -0.4 + k * 0.1, 0.55)


def rhythm(mix: Mix) -> None:
    mix.part("rhythm")
    mix.add(taiko(), CUE["downbeat"], 0.46, 0.0, 0.25)
    mix.add(taiko(), CUE["seal"], 0.30, 0.0, 0.25)
    for bar in range(8):
        mix.add(suzu(26, 0.05, 0.13), when(bar * 4), 0.13, 0.4, 0.4)
        if 1 <= bar < 7:
            mix.add(tsuzumi(214), when(bar * 4 + 1), 0.20, -0.3, 0.35)
            mix.add(tsuzumi(214), when(bar * 4 + 3), 0.16, -0.3, 0.35)
            mix.add(tsuzumi(262, 0.1), when(bar * 4 + 3.5), 0.11, -0.3, 0.35)


def animals(mix: Mix) -> None:
    mix.part("effects")
    mix.add(tsuzumi(205, 0.2, 0.42), CUE["sheep"], 0.50, -0.1, 0.35)
    mix.add(tsuzumi(318, 0.15, 0.46), CUE["lamb"], 0.40, 0.25, 0.35)
    mix.add(collar(2340), CUE["sheep"] + 0.05, 0.22, -0.1, 0.4)
    mix.add(collar(3050), CUE["lamb"] + 0.05, 0.18, 0.25, 0.4)
    for at, f, pan in ((CUE["ramHop"], 2340, -0.1), (CUE["ramHop"] + BEAT, 2340, -0.1), (CUE["lambHop"], 3050, 0.25),
                       (CUE["lambHop"] + 0.46, 3050, 0.25), (CUE["lambHopAgain"] + 0.44, 3050, 0.25), (CUE["bow"] + 0.35, 2340, -0.1), (CUE["bow"] + 0.55, 3050, 0.25)):
        mix.add(collar(f), at, 0.15, pan, 0.4)
    # Brush on paper, one breath per column, then the seal.
    for at, length in ((CUE["message"], BEAT * 1.5), (CUE["message"] + BEAT * 1.5, BEAT * 1.5), (CUE["message"] + BEAT * 3, BEAT * 1.5)):
        mix.add(sweep(length, 2100, 1300, lambda k: np.sin(np.pi * k) * (0.55 + 0.45 * np.sin(k * 31))), at, 0.035, 0.1, 0.15)
    mix.add(tsuzumi(176, 0.13, 0.1), CUE["seal"], 0.42, -0.3, 0.3)


def main() -> None:
    mix = Mix(LENGTH)
    for part in (opening, night, tune, rhythm, animals):
        part(mix)
    master(mix, (5.6, 23), (CUE["downbeat"], CUE["seal"]), "nenga", *sys.argv[1:])


if __name__ == "__main__":
    main()

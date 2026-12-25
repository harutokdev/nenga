"""Synthesise the soundtrack from nothing: temple bell, paper, koto, small drums and bells.

    python tools/build_audio.py          (needs numpy, scipy and ffmpeg)

The tune is 「一月一日」(1893) by 上真行 (Ue Sanemichi, 1851-1937), long in the public domain.
All timings come from src/scene/cues.ts, so picture and sound cannot drift apart.
"""
import functools
import pathlib
import re
import subprocess
import sys

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

ROOT = pathlib.Path(__file__).resolve().parent.parent
CUES = (ROOT / "src" / "scene" / "cues.ts").read_text(encoding="utf-8")
CUE = {k: float(v) for k, v in re.findall(r"^\s+(\w+): ([\d.]+),", CUES, re.M)}
BEAT = float(re.search(r"BEAT = ([\d.]+)", CUES).group(1))
SR = 44100
LENGTH = 27.0
TARGET_LOUDNESS = -20.5  # dBFS RMS above 250 Hz, measured over the tune
rng = np.random.default_rng(2027)

NOTE = {"C": -9, "C#": -8, "D": -7, "D#": -6, "E": -5, "F": -4, "F#": -3, "G": -2, "G#": -1, "A": 0, "A#": 1, "B": 2}


def hz(name):
    return 440.0 * 2 ** ((NOTE[name[:-1]] + 12 * (int(name[-1]) - 4)) / 12)


def band(x, low=None, high=None, order=2):
    if low and high:
        sos = butter(order, [low, high], "bandpass", fs=SR, output="sos")
    elif low:
        sos = butter(order, low, "highpass", fs=SR, output="sos")
    else:
        sos = butter(order, high, "lowpass", fs=SR, output="sos")
    return sosfilt(sos, x)


class Mix:
    """Two stereo buses per part: what is heard directly and what is sent to the room."""

    def __init__(self):
        self.parts = {}
        self.part("other")

    def part(self, name):
        n = int(LENGTH * SR)
        self.dry, self.wet = self.parts.setdefault(name, (np.zeros((n, 2)), np.zeros((n, 2))))

    def add(self, sound, at, gain=1.0, pan=0.0, send=0.3):
        i = int(round(at * SR))
        n = min(len(sound), len(self.dry) - i)
        if n <= 0:
            return
        angle = (pan + 1) * np.pi / 4
        stereo = np.outer(sound[:n] * gain, [np.cos(angle), np.sin(angle)]) * np.sqrt(2)
        self.dry[i:i + n] += stereo
        self.wet[i:i + n] += stereo * send


def time(seconds):
    return np.arange(int(seconds * SR)) / SR


def body():
    """Impulse response of a paulownia soundboard: a handful of short, broad resonances."""
    t = time(0.16)
    ir = np.zeros_like(t)
    for f, tau, a in ((172, 0.030, 0.5), (268, 0.026, 0.6), (415, 0.020, 0.5), (640, 0.014, 0.4), (980, 0.010, 0.3), (1520, 0.007, 0.22)):
        ir += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t)
    return ir / np.sqrt(np.sum(ir ** 2))


BODY = body()


@functools.lru_cache(maxsize=None)
def koto(name, velocity=1.0, seconds=None, pluck=0.085):
    f0 = hz(name)
    ring = 2.3 * (196 / f0) ** 0.5
    t = time(seconds or min(6.0, ring * 3.2))
    out = np.zeros_like(t)
    bright = 0.75 + 0.45 * velocity
    # The string is sharp for an instant while the plectrum still stretches it.
    bend = t + 0.0022 * velocity * 0.05 * (1 - np.exp(-t / 0.05))
    for n in range(1, int(min(42, 14500 / f0)) + 1):
        f = n * f0 * np.sqrt(1 + 0.00009 * n * n)
        amp = abs(np.sin(np.pi * n * pluck)) / n ** 0.72 * np.exp(-f / (6200 * bright))
        tau = ring / (1 + 0.12 * (n - 1) + (f / 4600) ** 1.5)
        a, b = rng.uniform(0, 2 * np.pi, 2)
        # Vertical and horizontal vibration die at different speeds and beat gently.
        out += amp * (0.7 * np.exp(-t / (tau * 0.55)) * np.sin(2 * np.pi * f * bend + a)
                      + 0.5 * np.exp(-t / tau) * np.sin(2 * np.pi * f * 1.0007 * bend + b))
    out *= 1 - np.exp(-t / 0.0007)
    nail = band(rng.standard_normal(int(0.02 * SR)), 1800, 7500) * np.exp(-time(0.02) / 0.0032)
    out[:len(nail)] += nail * 0.16 * velocity
    out = 0.8 * out + 0.26 * fftconvolve(out, BODY)[:len(out)]
    out *= np.minimum(1, (len(t) - np.arange(len(t))) / (0.7 * SR)) ** 1.5
    return out * velocity * 0.5


def bell():
    """Bonsho, struck once: the last stroke of the old year."""
    t = time(11)
    out = np.zeros_like(t)
    f0 = 110.0
    for ratio, tau, a, beat in ((1.0, 5.2, 1.0, 0.55), (1.98, 2.9, 0.55, 0.9), (2.44, 2.0, 0.40, 1.3), (3.03, 1.3, 0.30, 1.7),
                                (4.12, 0.85, 0.22, 2.3), (5.38, 0.5, 0.16, 3.1), (6.9, 0.3, 0.10, 4.0)):
        f = f0 * ratio
        out += a * np.exp(-t / tau) * (np.sin(2 * np.pi * f * t) + 0.55 * np.sin(2 * np.pi * (f + beat) * t + 1.0))
    out *= 1 - np.exp(-t / 0.004)
    thud = band(rng.standard_normal(len(t)), high=260) * np.exp(-t / 0.045) * 2.2
    return band((out + thud) * 0.32, high=2600)


def tsuzumi(f=228, tau=0.17, rise=0.16):
    """Small shoulder drum: its skin tightens after the stroke, so the pitch leaps up: pon!"""
    t = time(0.8)
    glide = f * (1 + rise * (1 - np.exp(-t / 0.045)))
    phase = 2 * np.pi * np.cumsum(glide) / SR
    out = np.sin(phase) * np.exp(-t / tau) + 0.35 * np.sin(phase * 1.61) * np.exp(-t / (tau * 0.45)) + 0.16 * np.sin(phase * 2.4) * np.exp(-t / (tau * 0.25))
    tap = band(rng.standard_normal(len(t)), 700, 3800) * np.exp(-t / 0.006)
    return (out * (1 - np.exp(-t / 0.0012)) + tap * 0.35) * 0.5


def taiko():
    t = time(2.4)
    phase = 2 * np.pi * np.cumsum(58 + 46 * np.exp(-t / 0.055)) / SR
    out = np.sin(phase) * np.exp(-t / 0.55) + 0.4 * np.sin(phase * 1.52) * np.exp(-t / 0.22)
    skin = band(rng.standard_normal(len(t)), 90, 700) * np.exp(-t / 0.03)
    return (out * (1 - np.exp(-t / 0.002)) + skin * 0.6) * 0.6


def suzu(count=46, spread=0.16, tau=0.22, low=2900, high=8200):
    """Kagura bells: a handful of small jingles that never land together."""
    t = time(1.6)
    out = np.zeros_like(t)
    for _ in range(count):
        at = int(abs(rng.normal(0, spread)) * SR)
        f = rng.uniform(low, high)
        n = len(t) - at
        if n > 0:
            out[at:] += rng.uniform(0.3, 1) * np.exp(-t[:n] / (tau * rng.uniform(0.5, 1.4))) * np.sin(2 * np.pi * f * t[:n])
    return out / np.sqrt(count) * 0.42


def collar(f=2480):
    t = time(1.1)
    out = sum(a * np.exp(-t / tau) * np.sin(2 * np.pi * f * r * t) for r, a, tau in ((1, 1, 0.30), (1.47, 0.55, 0.2), (2.09, 0.4, 0.13), (2.9, 0.2, 0.08)))
    return out * (1 - np.exp(-t / 0.0008)) * 0.3


def sho(notes, seconds, attack, release):
    """The mouth organ of court music, far in the background."""
    t = time(seconds)
    out = np.zeros_like(t)
    for name in notes:
        f = hz(name)
        for detune in (-0.0011, 0.0009):
            for n in range(1, 7):
                if n * f < 5200:
                    out += np.sin(2 * np.pi * n * f * (1 + detune) * t + rng.uniform(0, 6.28)) / n ** 1.35
    env = np.minimum(1, t / attack) ** 1.6 * np.minimum(1, (seconds - t) / release) ** 1.4
    return band(out * env / len(notes), high=3600) * 0.16


def sweep(seconds, start, stop, shape):
    """Band of air noise whose centre moves: cord on paper, a page turning."""
    t = time(seconds)
    noise = rng.standard_normal(len(t))
    out = np.zeros_like(t)
    steps = 24
    window = np.hanning(2 * len(t) // steps + 2)
    hop = len(window) // 2
    for i in range(steps + 1):
        f = start * (stop / start) ** (i / steps)
        a = i * hop - hop
        lo, hi = max(0, a), min(len(t), a + len(window))
        if hi > lo:
            out[lo:hi] += band(noise[lo:hi], f * 0.72, min(16000, f * 1.38)) * window[lo - a:hi - a]
    return out * shape(t / seconds)


def flap(seconds=0.09, f=900):
    t = time(seconds)
    return band(rng.standard_normal(len(t)), f * 0.6, f * 2.6) * np.exp(-t / (seconds * 0.24)) * (1 - np.exp(-t / 0.002))


def opening(mix):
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


def night(mix):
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


def when(beat):
    """Beats to seconds, easing into the last bar."""
    slow = max(0.0, beat - 26)
    return CUE["downbeat"] + BEAT * (beat + slow * slow * 0.028)


def tune(mix):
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


def rhythm(mix):
    mix.part("rhythm")
    mix.add(taiko(), CUE["downbeat"], 0.46, 0.0, 0.25)
    mix.add(taiko(), CUE["seal"], 0.30, 0.0, 0.25)
    for bar in range(8):
        mix.add(suzu(26, 0.05, 0.13), when(bar * 4), 0.13, 0.4, 0.4)
        if 1 <= bar < 7:
            mix.add(tsuzumi(214), when(bar * 4 + 1), 0.20, -0.3, 0.35)
            mix.add(tsuzumi(214), when(bar * 4 + 3), 0.16, -0.3, 0.35)
            mix.add(tsuzumi(262, 0.1), when(bar * 4 + 3.5), 0.11, -0.3, 0.35)


def animals(mix):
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


def room(wet):
    """A wooden hall: diffuse, warm, about two seconds."""
    t = time(2.6)
    out = np.zeros_like(wet)
    for ch in range(2):
        noise = rng.standard_normal(len(t))
        ir = band(noise, 260, 7000) * np.exp(-t / 0.34) + band(noise, 260, 1800) * np.exp(-t / 0.58) * 0.55
        ir[: int(0.014 * SR)] = 0
        ir /= np.sqrt(np.sum(ir ** 2))
        out[:, ch] = fftconvolve(wet[:, ch], ir)[: len(wet)]
    return out


def report(stems, gain):
    """Loudness of every part as a phone speaker would play it, where it matters."""
    window = slice(int(CUE["downbeat"] * SR), int(CUE["seal"] * SR))
    for name, stem in stems.items():
        x = band(stem.mean(1) * gain, low=250)
        level = lambda y: 20 * np.log10(np.sqrt(np.mean(y ** 2)) + 1e-9)
        print(f"  {name:14s} whole {level(x):6.1f} dB   during the greeting {level(x[window]):6.1f} dB")


def main():
    mix = Mix()
    for part in (opening, night, tune, rhythm, animals):
        part(mix)
    stems = {name: dry + room(wet) * 0.75 for name, (dry, wet) in mix.parts.items()}
    out = sum(stems.values())
    # A phone speaker cannot move this much air; leaving it out keeps the mix clear.
    out = np.column_stack([band(out[:, c], low=55) for c in range(2)])
    gain = 10 ** (TARGET_LOUDNESS / 20) / np.sqrt(np.mean(band(out[int(5.6 * SR):int(23 * SR)].mean(1), low=250) ** 2))
    out *= gain
    # Only the few strongest peaks are rounded off.
    knee = 0.72
    over = np.abs(out) > knee
    out[over] = np.sign(out[over]) * (knee + (0.97 - knee) * np.tanh((np.abs(out[over]) - knee) / (0.97 - knee)))
    report(stems, gain)
    fade = np.minimum(1, (len(out) - np.arange(len(out))) / (2.5 * SR))[:, None]
    out *= fade
    wav = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "tools" / "nenga.wav"
    wavfile.write(wav, SR, (np.clip(out, -1, 1) * 32767).astype(np.int16))
    target = ROOT / "public" / "audio" / "nenga.mp3"
    target.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-c:a", "libmp3lame", "-b:a", "96k", str(target)], check=True)
    rms = 20 * np.log10(np.sqrt(np.mean(out ** 2)))
    print(f"{target.name}: {target.stat().st_size // 1024} KB, peak {np.abs(out).max():.2f}, rms {rms:.1f} dBFS")


if __name__ == "__main__":
    main()

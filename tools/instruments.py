"""Instruments synthesised from nothing, and the room and the desk they are mixed in.

Used by build_audio.py (the card) and build_reply_audio.py (the reply). Needs numpy, scipy and ffmpeg.
"""
import functools
import pathlib
import re
import subprocess
from collections.abc import Callable, Sequence

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, sosfilt

ROOT = pathlib.Path(__file__).resolve().parent.parent
SR = 44100
TARGET_LOUDNESS = -20.5  # dBFS RMS above 250 Hz, measured over the tune
rng = np.random.default_rng(2027)

NOTE = {"C": -9, "C#": -8, "D": -7, "D#": -6, "E": -5, "F": -4, "F#": -3, "G": -2, "G#": -1, "A": 0, "A#": 1, "B": 2}


def hz(name: str) -> float:
    return 440.0 * 2 ** ((NOTE[name[:-1]] + 12 * (int(name[-1]) - 4)) / 12)


def band(x: np.ndarray, low: float | None = None, high: float | None = None, order: int = 2) -> np.ndarray:
    if low and high:
        sos = butter(order, [low, high], "bandpass", fs=SR, output="sos")
    elif low:
        sos = butter(order, low, "highpass", fs=SR, output="sos")
    else:
        sos = butter(order, high, "lowpass", fs=SR, output="sos")
    return sosfilt(sos, x)


class Mix:
    """Two stereo buses per part: what is heard directly and what is sent to the room."""

    def __init__(self, seconds: float) -> None:
        self.seconds = seconds
        self.parts = {}
        self.part("other")

    def part(self, name: str) -> None:
        n = int(self.seconds * SR)
        self.dry, self.wet = self.parts.setdefault(name, (np.zeros((n, 2)), np.zeros((n, 2))))

    def add(self, sound: np.ndarray, at: float, gain: float = 1.0, pan: float = 0.0, send: float = 0.3) -> None:
        i = int(round(at * SR))
        n = min(len(sound), len(self.dry) - i)
        if n <= 0:
            return
        angle = (pan + 1) * np.pi / 4
        stereo = np.outer(sound[:n] * gain, [np.cos(angle), np.sin(angle)]) * np.sqrt(2)
        self.dry[i:i + n] += stereo
        self.wet[i:i + n] += stereo * send


def time(seconds: float) -> np.ndarray:
    return np.arange(int(seconds * SR)) / SR


def body() -> np.ndarray:
    """Impulse response of a paulownia soundboard: a handful of short, broad resonances."""
    t = time(0.16)
    ir = np.zeros_like(t)
    for f, tau, a in ((172, 0.030, 0.5), (268, 0.026, 0.6), (415, 0.020, 0.5), (640, 0.014, 0.4), (980, 0.010, 0.3), (1520, 0.007, 0.22)):
        ir += a * np.exp(-t / tau) * np.sin(2 * np.pi * f * t)
    return ir / np.sqrt(np.sum(ir ** 2))


BODY = body()


@functools.lru_cache(maxsize=None)
def koto(name: str, velocity: float = 1.0, seconds: float | None = None, pluck: float = 0.085) -> np.ndarray:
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


def bell() -> np.ndarray:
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


def tsuzumi(f: float = 228, tau: float = 0.17, rise: float = 0.16) -> np.ndarray:
    """Small shoulder drum: its skin tightens after the stroke, so the pitch leaps up: pon!"""
    t = time(0.8)
    glide = f * (1 + rise * (1 - np.exp(-t / 0.045)))
    phase = 2 * np.pi * np.cumsum(glide) / SR
    out = np.sin(phase) * np.exp(-t / tau) + 0.35 * np.sin(phase * 1.61) * np.exp(-t / (tau * 0.45)) + 0.16 * np.sin(phase * 2.4) * np.exp(-t / (tau * 0.25))
    tap = band(rng.standard_normal(len(t)), 700, 3800) * np.exp(-t / 0.006)
    return (out * (1 - np.exp(-t / 0.0012)) + tap * 0.35) * 0.5


def taiko() -> np.ndarray:
    t = time(2.4)
    phase = 2 * np.pi * np.cumsum(58 + 46 * np.exp(-t / 0.055)) / SR
    out = np.sin(phase) * np.exp(-t / 0.55) + 0.4 * np.sin(phase * 1.52) * np.exp(-t / 0.22)
    skin = band(rng.standard_normal(len(t)), 90, 700) * np.exp(-t / 0.03)
    return (out * (1 - np.exp(-t / 0.002)) + skin * 0.6) * 0.6


def suzu(count: int = 46, spread: float = 0.16, tau: float = 0.22, low: float = 2900, high: float = 8200) -> np.ndarray:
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


def collar(f: float = 2480) -> np.ndarray:
    t = time(1.1)
    out = sum(a * np.exp(-t / tau) * np.sin(2 * np.pi * f * r * t) for r, a, tau in ((1, 1, 0.30), (1.47, 0.55, 0.2), (2.09, 0.4, 0.13), (2.9, 0.2, 0.08)))
    return out * (1 - np.exp(-t / 0.0008)) * 0.3


def sho(notes: Sequence[str], seconds: float, attack: float, release: float) -> np.ndarray:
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


def sweep(seconds: float, start: float, stop: float, shape: Callable[[np.ndarray], np.ndarray]) -> np.ndarray:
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


def flap(seconds: float = 0.09, f: float = 900) -> np.ndarray:
    t = time(seconds)
    return band(rng.standard_normal(len(t)), f * 0.6, f * 2.6) * np.exp(-t / (seconds * 0.24)) * (1 - np.exp(-t / 0.002))


def room(wet: np.ndarray) -> np.ndarray:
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


def read_cues(path: str) -> tuple[dict[str, float], float]:
    """The time table of a card: its moments and the length of a beat, both in seconds."""
    text = (ROOT / path).read_text(encoding="utf-8")
    cues = {k: float(v) for k, v in re.findall(r"^\s+(\w+): ([\d.]+),", text, re.M)}
    return cues, float(re.search(r"BEAT = ([\d.]+)", text).group(1))


def report(stems: dict[str, np.ndarray], gain: float, window: tuple[float, float]) -> None:
    """Loudness of every part as a phone speaker would play it, where it matters."""
    span = slice(*(int(t * SR) for t in window))
    level = lambda y: 20 * np.log10(np.sqrt(np.mean(y ** 2)) + 1e-9)
    for name, stem in stems.items():
        x = band(stem.mean(1) * gain, low=250)
        print(f"  {name:14s} whole {level(x):6.1f} dB   during the greeting {level(x[span]):6.1f} dB")


def master(mix: Mix, tune: tuple[float, float], greeting: tuple[float, float], name: str, wav: str | None = None) -> None:
    """Mix down to public/audio/<name>.mp3. `tune` and `greeting`: from when to when the tune plays and the greeting is written."""
    stems = {part: dry + room(wet) * 0.75 for part, (dry, wet) in mix.parts.items()}
    out = sum(stems.values())
    # A phone speaker cannot move this much air; leaving it out keeps the mix clear.
    out = np.column_stack([band(out[:, c], low=55) for c in range(2)])
    gain = 10 ** (TARGET_LOUDNESS / 20) / np.sqrt(np.mean(band(out[int(tune[0] * SR):int(tune[1] * SR)].mean(1), low=250) ** 2))
    out *= gain
    # Only the few strongest peaks are rounded off.
    knee = 0.72
    over = np.abs(out) > knee
    out[over] = np.sign(out[over]) * (knee + (0.97 - knee) * np.tanh((np.abs(out[over]) - knee) / (0.97 - knee)))
    report(stems, gain, greeting)
    fade = np.minimum(1, (len(out) - np.arange(len(out))) / (2.5 * SR))[:, None]
    out *= fade
    wav = pathlib.Path(wav) if wav else ROOT / "tools" / f"{name}.wav"
    wavfile.write(wav, SR, (np.clip(out, -1, 1) * 32767).astype(np.int16))
    target = ROOT / "public" / "audio" / f"{name}.mp3"
    target.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-c:a", "libmp3lame", "-b:a", "96k", str(target)], check=True)
    rms = 20 * np.log10(np.sqrt(np.mean(out ** 2)))
    print(f"{target.name}: {target.stat().st_size // 1024} KB, peak {np.abs(out).max():.2f}, rms {rms:.1f} dBFS")

"""Build the small bundled instrument sample bank in static/samples/.

The files are rendered locally from simple physical models (additive piano,
Karplus-Strong guitar, bowed violin, breathy flute). They are original audio,
so the app can play sampled tones without downloading third-party recordings.
Run: python scripts/build-samples.py
"""
from __future__ import annotations

import math
import wave
from pathlib import Path

import numpy as np

RATE = 22050
ROOTS = {
    "piano": [48, 60, 72, 84],
    "guitar": [40, 52, 64, 76],
    "violin": [55, 67, 79, 91],
    "flute": [60, 72, 84, 96],
}
OUT = Path(__file__).resolve().parents[1] / "static" / "samples"


def hz(midi: int) -> float:
    return 440.0 * 2 ** ((midi - 69) / 12)


def write_wav(name: str, data: np.ndarray) -> None:
    peak = float(np.max(np.abs(data))) or 1.0
    pcm = np.int16(np.clip(data / peak * 0.86, -1, 1) * 32767)
    path = OUT / f"{name}.wav"
    with wave.open(str(path), "wb") as handle:
        handle.setnchannels(1)
        handle.setsampwidth(2)
        handle.setframerate(RATE)
        handle.writeframes(pcm.tobytes())


def fade_tail(data: np.ndarray, seconds: float = 0.05) -> np.ndarray:
    n = min(len(data), int(seconds * RATE))
    if n > 0:
        data[-n:] *= np.linspace(1, 0, n)
    return data


def piano(root: int) -> np.ndarray:
    f0 = hz(root)
    t = np.arange(int(2.2 * RATE)) / RATE
    out = np.zeros_like(t)
    for k in range(1, 9):
        freq = k * f0 * math.sqrt(1 + 0.0004 * k * k)
        if freq > RATE / 2:
            break
        amp = (1.0 / k ** 1.45) * np.exp(-t * (1.1 + k * 0.75))
        for detune in (-0.0009, 0.0008):
            out += amp * 0.5 * np.sin(2 * np.pi * freq * (1 + detune) * t + k * 0.7)
    attack = 1 - np.exp(-t / 0.004)
    hammer = np.random.default_rng(root).normal(0, 1, len(t)) * np.exp(-t / 0.012) * 0.08
    return fade_tail((out + hammer) * attack)


def guitar(root: int) -> np.ndarray:
    f0 = hz(root)
    n = max(8, int(round(RATE / f0)))
    rng = np.random.default_rng(root + 1000)
    buf = rng.normal(0, 1, n)
    buf = np.convolve(buf, np.ones(3) / 3, mode="same")
    length = int(2.0 * RATE)
    out = np.zeros(length)
    idx = 0
    for i in range(length):
        nxt = (idx + 1) % n
        value = buf[idx]
        out[i] = value
        buf[idx] = 0.9965 * 0.5 * (value + buf[nxt]) + 0.0005 * rng.normal()
        idx = nxt
    # Gentle body resonance and pluck transient.
    out += 0.15 * np.sin(2 * np.pi * f0 * np.arange(length) / RATE) * np.exp(-np.arange(length) / RATE / 0.25)
    out *= 1 - np.exp(-np.arange(length) / RATE / 0.002)
    return fade_tail(out, 0.08)


def violin(root: int) -> np.ndarray:
    f0 = hz(root)
    t = np.arange(int(1.4 * RATE)) / RATE
    vibrato = 1 + 0.0035 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.35, 0, 1)
    phase = 2 * np.pi * f0 * np.cumsum(vibrato) / RATE
    out = np.zeros_like(t)
    for k in range(1, 13):
        if k * f0 > RATE / 2:
            break
        amp = (1.0 / k ** 1.15) * (1.0 if k % 2 else 0.82)
        out += amp * np.sin(k * phase + 0.2 * k)
    rng = np.random.default_rng(root + 2000)
    noise = np.convolve(rng.normal(0, 1, len(t)), np.ones(6) / 6, mode="same")
    out = out * 0.7 + noise * 0.05
    envelope = np.clip(t / 0.11, 0, 1) * np.clip((t[-1] - t) / 0.12, 0, 1)
    return fade_tail(out * envelope, 0.04)


def flute(root: int) -> np.ndarray:
    f0 = hz(root)
    t = np.arange(int(1.4 * RATE)) / RATE
    vibrato = 1 + 0.003 * np.sin(2 * np.pi * 4.8 * t) * np.clip(t / 0.4, 0, 1)
    phase = 2 * np.pi * f0 * np.cumsum(vibrato) / RATE
    out = np.sin(phase) + 0.16 * np.sin(2 * phase) + 0.05 * np.sin(3 * phase)
    rng = np.random.default_rng(root + 3000)
    breath = np.convolve(rng.normal(0, 1, len(t)), np.ones(8) / 8, mode="same")
    out = out * 0.85 + breath * 0.06
    envelope = np.clip(t / 0.06, 0, 1) * np.clip((t[-1] - t) / 0.1, 0, 1)
    return fade_tail(out * envelope, 0.03)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    builders = {"piano": piano, "guitar": guitar, "violin": violin, "flute": flute}
    count = 0
    for name, roots in ROOTS.items():
        builder = builders[name]
        for root in roots:
            write_wav(f"{name}-{root}", builder(root))
            count += 1
    print(f"Wrote {count} sample files to {OUT}")


if __name__ == "__main__":
    main()

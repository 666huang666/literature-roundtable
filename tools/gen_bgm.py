# -*- coding: utf-8 -*-
"""文献圆桌默认背景音乐生成器（原创，无版权素材）。

风格：轻缓柔畅的纯音乐 —— 慢速暖色合成铺底（pad）+ 毡感钢琴分解和弦 + 少量钟琴点缀 + 轻低音。
做法：全部用 numpy 合成，按 24 小节（72 BPM，80 秒）循环；所有音符、回声与混响都按总长度
取模叠加（循环卷积），所以首尾无缝，<audio loop> 播完一遍直接接上不会有断点。

用法：python tools/gen_bgm.py public/audio/bgm.mp3
依赖：numpy、ffmpeg。
"""
import os
import subprocess
import sys
import wave

import numpy as np

SR = 44100
BPM = 72.0
BEAT = 60.0 / BPM
BAR = 4 * BEAT
BARS = 24
N = int(round(BARS * BAR * SR))
rng = np.random.default_rng(20261224)


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12.0)


def place(buf, start_s, monaural, pan=0.0, gain=1.0):
    """把单声道片段按声像叠到立体声缓冲区里，超出末尾的部分绕回开头（保证循环无缝）。"""
    n = len(monaural)
    if n == 0:
        return
    start = int(round(start_s * SR)) % N
    ang = (pan + 1.0) * np.pi / 4.0
    left, right = np.cos(ang) * gain, np.sin(ang) * gain
    first = min(n, N - start)
    buf[start:start + first, 0] += monaural[:first] * left
    buf[start:start + first, 1] += monaural[:first] * right
    rest = n - first
    if rest > 0:
        buf[:rest, 0] += monaural[first:] * left
        buf[:rest, 1] += monaural[first:] * right


def pad_note(freq, dur, attack=1.15, release=1.9):
    n = int((dur + release) * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for det in (-0.0016, 0.0, 0.0019):
        f = freq * (1.0 + det)
        sig += 0.55 * np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi))
        sig += 0.22 * np.sin(2 * np.pi * 2 * f * t + rng.uniform(0, 2 * np.pi))
        sig += 0.07 * np.sin(2 * np.pi * 3 * f * t + rng.uniform(0, 2 * np.pi))
    env = np.ones(n)
    a = int(attack * SR)
    env[:a] = np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    r = int(release * SR)
    env[-r:] = np.cos(np.linspace(0, np.pi / 2, r)) ** 2
    env *= 1.0 + 0.07 * np.sin(2 * np.pi * 0.17 * t + rng.uniform(0, 2 * np.pi))
    sig *= env
    return sig / 3.0


def piano_note(freq, dur=3.2, bright=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for k in range(1, 10):
        fk = k * freq * np.sqrt(1.0 + 0.00042 * k * k)
        if fk > 7800:
            break
        amp = (1.0 / (k ** (1.75 - 0.25 * bright)))
        tau = (1.5 / (1.0 + 0.55 * (k - 1))) * (220.0 / freq) ** 0.3
        sig += amp * np.exp(-t / tau) * np.sin(2 * np.pi * fk * t + rng.uniform(0, 2 * np.pi))
    sig *= 1.0 - np.exp(-t / 0.007)          # 毡感：起音柔，不带硬敲击
    rel = int(0.12 * SR)
    sig[-rel:] *= np.cos(np.linspace(0, np.pi / 2, rel)) ** 2
    return sig / np.max(np.abs(sig))


def bell_note(freq, dur=4.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for ratio, amp, tau in ((1.0, 1.0, 2.4), (2.0, 0.30, 1.3), (3.01, 0.16, 0.8), (4.2, 0.07, 0.45)):
        sig += amp * np.exp(-t / tau) * np.sin(2 * np.pi * freq * ratio * t + rng.uniform(0, 2 * np.pi))
    sig *= 1.0 - np.exp(-t / 0.012)
    rel = int(0.3 * SR)
    sig[-rel:] *= np.cos(np.linspace(0, np.pi / 2, rel)) ** 2
    return sig / np.max(np.abs(sig))


def bass_note(freq, dur=3.4):
    n = int(dur * SR)
    t = np.arange(n) / SR
    sig = np.sin(2 * np.pi * freq * t)
    sig += 0.22 * np.exp(-t / 0.9) * np.sin(2 * np.pi * 2 * freq * t)
    sig += 0.06 * np.exp(-t / 0.5) * np.sin(2 * np.pi * 3 * freq * t)
    env = 1.0 - np.exp(-t / 0.06)
    env *= np.exp(-t / 3.2)
    rel = int(0.5 * SR)
    env[-rel:] *= np.cos(np.linspace(0, np.pi / 2, rel)) ** 2
    return sig * env


# 8 小节和弦进行：Fmaj7 | Cadd9/E | Dm9 | Bbmaj9 | F/A | Gm7 | Bbmaj9 | Cadd9
PROG = [
    {"bass": 41, "pad": [53, 57, 60, 64]},
    {"bass": 40, "pad": [52, 55, 60, 62]},
    {"bass": 38, "pad": [50, 53, 57, 60, 64]},
    {"bass": 46, "pad": [50, 53, 57, 60]},
    {"bass": 45, "pad": [53, 57, 60, 65]},
    {"bass": 43, "pad": [55, 58, 62, 65]},
    {"bass": 46, "pad": [50, 53, 57, 60, 64]},
    {"bass": 36, "pad": [48, 52, 55, 62]},
]

# 右手分解和弦：每小节八个八分音符位置，数字是音池下标，None 表示留白
ARP_PATTERNS = [
    [0, None, 2, 1, None, 3, 2, None],
    [0, 2, None, 3, 1, None, 4, 2],
    [0, None, 1, 3, None, 2, 4, None],
    [0, 2, 3, None, 4, 2, None, 1],
]

# 钟琴点缀：每 8 小节一组（小节号从 0 起，拍位从 0 起，MIDI 音高）
BELLS = [
    (0, 1.5, 81), (0, 3.0, 79),
    (1, 2.0, 76),
    (2, 1.0, 77), (2, 2.75, 76),
    (3, 1.5, 74),
    (4, 0.5, 72), (4, 2.0, 74), (4, 3.25, 76),
    (5, 1.5, 74),
    (6, 1.0, 72), (6, 2.5, 76),
    (7, 1.5, 72), (7, 3.0, 74),
]

pad = np.zeros((N, 2))
keys = np.zeros((N, 2))
bells = np.zeros((N, 2))
bass = np.zeros((N, 2))

for cycle in range(BARS // 8):
    for b in range(8):
        bar = cycle * 8 + b
        t0 = bar * BAR
        chord = PROG[b]

        # 铺底：整小节长音，稍微错开起音
        for i, m in enumerate(chord["pad"]):
            pan = -0.55 + 1.1 * (i / max(1, len(chord["pad"]) - 1))
            place(pad, t0 - 0.12 + i * 0.03, pad_note(hz(m), BAR + 0.25), pan, 0.060)

        # 低音：小节头一下，第三拍轻补一下
        place(bass, t0, bass_note(hz(chord["bass"]), 3.2), 0.0, 0.115)
        place(bass, t0 + 2 * BEAT, bass_note(hz(chord["bass"] + 12), 1.9), 0.0, 0.040)

        # 毡感钢琴：左手根音与五度，右手按四种分解型轮换
        pool = sorted(set(chord["pad"] + [m + 12 for m in chord["pad"][:2]]))
        place(keys, t0 + 0.02, piano_note(hz(chord["bass"] - 12 + 12), 3.6, 0.7), -0.18, 0.135)
        place(keys, t0 + 2 * BEAT + 0.03, piano_note(hz(pool[1] - 12), 2.8, 0.6), -0.12, 0.080)
        pattern = ARP_PATTERNS[(bar + cycle) % len(ARP_PATTERNS)]
        for step, idx in enumerate(pattern):
            if idx is None:
                continue
            if rng.random() < 0.10:
                continue
            note = pool[idx % len(pool)]
            when = t0 + step * (BEAT / 2) + rng.uniform(-0.012, 0.012)
            vel = 0.34 + 0.22 * rng.random() + (0.10 if step in (0, 4) else 0.0)
            pan = rng.uniform(-0.38, 0.38)
            place(keys, when, piano_note(hz(note), 2.9, 0.85), pan, 0.20 * vel)

        # 钟琴：每个 8 小节循环取一次点缀
        for (mb, beat, m) in BELLS:
            if mb == b:
                when = t0 + beat * BEAT + rng.uniform(-0.01, 0.01)
                tone = bell_note(hz(m), 4.2)
                place(bells, when, tone, 0.28, 0.052)
                place(bells, when + 0.75 * BEAT, tone, -0.34, 0.018)   # 一点延迟回声
                place(bells, when + 1.5 * BEAT, tone, 0.18, 0.008)

# 空气感：很轻的一层带通噪声，随长周期缓慢起伏
noise = rng.standard_normal(N)
spec = np.fft.rfft(noise)
freqs = np.fft.rfftfreq(N, 1.0 / SR)
shape = np.exp(-((freqs - 520.0) / 380.0) ** 2)
air = np.fft.irfft(spec * shape, N)
air /= np.max(np.abs(air))
air = air.reshape(-1, 1) * 0.012

dry = pad + keys + bells
wet_in = dry + 0.6 * bass


def reverb_ir(seed, length=2.6, tau=0.55):
    r = np.random.default_rng(seed)
    n = int(length * SR)
    t = np.arange(n) / SR
    x = r.standard_normal(n) * np.exp(-t / tau)
    x[: int(0.018 * SR)] = 0.0
    x = x + 0.55 * np.roll(x, int(0.031 * SR))      # 一点早期反射，声音更开阔
    x[-int(0.2 * SR):] *= np.linspace(1.0, 0.0, int(0.2 * SR)) ** 2
    x = np.concatenate([x, np.zeros(N - n)])
    X = np.fft.rfft(x) * np.exp(-(freqs / 3600.0) ** 2)
    x = np.fft.irfft(X, N)
    return x / np.sqrt(np.sum(x * x))


wet = np.zeros((N, 2))
for ch, seed in ((0, 11), (1, 29)):
    ir = reverb_ir(seed)
    sig = wet_in[:, ch] + (0.35 if ch == 0 else -0.35) * wet_in[:, 1 - ch]
    wet[:, ch] = np.fft.irfft(np.fft.rfft(sig) * np.fft.rfft(ir), N)

mix = wet_in + 0.24 * wet + air
mix = mix - np.mean(mix, axis=0)

# 压低起伏、留足余量：先按 RMS 定响度，再用 tanh 软削峰，最后峰值归一到 0.80
rms = np.sqrt(np.mean(mix ** 2))
mix = mix * (0.115 / rms)
mix = np.tanh(mix * 1.1) / 1.1
peak = np.max(np.abs(mix))
if peak > 0.80:
    mix = mix * (0.80 / peak)


def write_wav(path, data):
    pcm = np.int16(np.clip(data, -1.0, 1.0) * 32767)
    with wave.open(path, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def main():
    out_mp3 = sys.argv[1] if len(sys.argv) > 1 else "public/audio/bgm.mp3"
    os.makedirs(os.path.dirname(out_mp3) or ".", exist_ok=True)
    wav_path = os.path.splitext(out_mp3)[0] + ".wav"
    write_wav(wav_path, mix)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path,
           "-codec:a", "libmp3lame", "-b:a", "96k", "-ar", str(SR), out_mp3]
    subprocess.run(cmd, check=True)
    os.remove(wav_path)
    print("duration=%.2fs  peak=%.3f  rms=%.4f  bytes=%d" % (
        N / SR, float(np.max(np.abs(mix))), float(np.sqrt(np.mean(mix ** 2))), os.path.getsize(out_mp3)))


if __name__ == "__main__":
    main()

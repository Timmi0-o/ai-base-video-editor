"""Voice cleanup, fades and background music ducking for the final mix."""

from tools import PIPELINE_DIR

NOISE_MODEL = PIPELINE_DIR / "models" / "sh.rnnn"
NOISE_FRAME_PAD = 960
SAMPLE_RATE = 48000
MUSIC_VOLUME = 0.16
MUSIC_FADE = 1.5
EDGE_FADE = 0.5


def voice_chain(clean, duration):
    if not clean:
        return "anull"
    # arnndn turns the last partial 480-sample block into NaN, so pad past it and cut back.
    return (
        "highpass=f=70,"
        f"apad=pad_len={NOISE_FRAME_PAD},"
        f"arnndn=m={NOISE_MODEL}:mix=0.9,"
        f"atrim=end_sample={round(duration * SAMPLE_RATE)},"
        "acompressor=threshold=0.09:ratio=3:attack=5:release=120:makeup=2,"
        "loudnorm=I=-14:TP=-1.5:LRA=9,"
        "aresample=48000"
    )


def fade_suffix(audio_fade, duration):
    if not audio_fade or duration <= 0.2:
        return ""
    fade = min(EDGE_FADE, duration / 4)
    fade_out = max(0.0, duration - fade)
    return f",afade=t=in:st=0:d={fade:.3f},afade=t=out:st={fade_out:.3f}:d={fade:.3f}"


def audio_graph(voice, clean, music_index, duration, music_volume=MUSIC_VOLUME, audio_fade=True):
    parts = []
    fades = fade_suffix(audio_fade, duration)
    if music_index is None:
        parts.append(f"[{voice}]{voice_chain(clean, duration)}{fades},aformat=channel_layouts=mono[afinal]")
        return parts, "afinal"

    fade_out = max(0.0, duration - MUSIC_FADE)
    stereo = "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo"
    parts.append(f"[{voice}]{voice_chain(clean, duration)},{stereo},asplit=2[vmix][vkey]")
    parts.append(
        f"[{music_index}:a]{stereo},volume={music_volume:.3f},"
        f"atrim=0:{duration:.3f},afade=t=in:d={MUSIC_FADE},afade=t=out:st={fade_out:.3f}:d={MUSIC_FADE}[music]"
    )
    parts.append("[music][vkey]sidechaincompress=threshold=0.03:ratio=10:attack=15:release=350[ducked]")
    parts.append(f"[vmix][ducked]amix=inputs=2:duration=first:normalize=0{fades},alimiter=limit=0.95[afinal]")
    return parts, "afinal"

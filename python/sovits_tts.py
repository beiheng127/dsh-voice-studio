# -*- coding: utf-8 -*-
"""GPT-SoVITS 自训练音色的推理包装（由 voice_studio_server 以子进程调用）。

用法:
  python sovits_tts.py --root <GPT-SoVITS 根目录> --gpt <..> --sovits <..>
      --ref <wav> --ref-text <..> --text <..> --out <wav>
      [--lang 中文] [--ref-lang 中文] [--speed 1.0]
"""
import argparse
import os
import sys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--gpt", required=True)
    ap.add_argument("--sovits", required=True)
    ap.add_argument("--ref", required=True)
    ap.add_argument("--ref-text", required=True)
    ap.add_argument("--text", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--lang", default="中文")
    ap.add_argument("--ref-lang", default="中文")
    ap.add_argument("--speed", type=float, default=1.0)
    a = ap.parse_args()

    os.chdir(a.root)
    sys.path.insert(0, a.root)
    import soundfile as sf
    from GPT_SoVITS.inference_webui import (
        change_gpt_weights,
        change_sovits_weights,
        get_tts_wav,
    )

    change_sovits_weights(a.sovits, prompt_language=a.ref_lang, text_language=a.lang)
    change_gpt_weights(a.gpt)

    last = None
    for x in get_tts_wav(
        ref_wav_path=a.ref,
        prompt_text=a.ref_text,
        prompt_language=a.ref_lang,
        text=a.text,
        text_language=a.lang,
        top_k=20,
        top_p=0.6,
        temperature=0.6,
        speed=a.speed,
    ):
        last = x
    if not last:
        raise SystemExit("no audio")
    sr, audio = last
    os.makedirs(os.path.dirname(os.path.abspath(a.out)) or ".", exist_ok=True)
    sf.write(a.out, audio, sr)
    print("OK " + a.out)


if __name__ == "__main__":
    main()

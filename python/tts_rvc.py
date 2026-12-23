"""说话页的 RVC 换声：把 edge-tts 合成好的语音过一遍选中的 RVC 音色。

用法: python tts_rvc.py <in.wav> <out.wav> <model-id>
模型目录跟翻唱共用：<RVC>/models/<model-id>/*.pth + *.index
"""
import glob
import os
import sys


def main():
    if len(sys.argv) < 4:
        raise SystemExit("usage: tts_rvc.py <in.wav> <out.wav> <model-id>")
    inp, outp, mid = sys.argv[1], sys.argv[2], os.path.basename(sys.argv[3])
    rvc_root = os.environ.get("RVC_ROOT") or r"C:\Users\ruia3\Desktop\RVC"
    d = os.path.join(rvc_root, "models", mid)
    if not os.path.isdir(d):
        raise SystemExit("找不到 RVC 音色: " + mid)
    pths = sorted(glob.glob(os.path.join(d, "*.pth")))
    if not pths:
        raise SystemExit("这个音色缺 .pth: " + mid)
    idxs = sorted(glob.glob(os.path.join(d, "*.index")))
    index = idxs[0] if idxs else ""

    import torch
    from rvc_python.infer import RVCInference

    dev = "cuda:0" if torch.cuda.is_available() else "cpu"
    rvc = RVCInference(device=dev)
    rvc.load_model(pths[0], version="v2", index_path=index)
    rvc.set_params(
        f0up_key=0,
        f0method="crepe",
        index_rate=0.3 if index else 0.0,
        filter_radius=3,
        resample_sr=0,
        rms_mix_rate=0.25,
        protect=0.33,
    )
    rvc.infer_file(inp, outp)
    if not os.path.isfile(outp) or os.path.getsize(outp) < 500:
        raise SystemExit("RVC 换声没有产出音频")
    print("ok", os.path.getsize(outp))


if __name__ == "__main__":
    main()

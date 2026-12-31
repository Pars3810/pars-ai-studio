from types import SimpleNamespace
import socket
import json
from pathlib import Path
import subprocess
import sys
import time
from PIL import Image, ImageOps
import requests
import os


ROOT = Path(sys.argv[2])
COMFY = Path(sys.argv[1])
OUTPUT = ROOT


def run(options):
    local_http = requests.Session()
    local_http.trust_env = False

    def request(path, data=None):
        response = local_http.request("GET" if data is None else "POST",
                                      f"http://127.0.0.1:{options.port}{path}", json=data, timeout=20)
        response.raise_for_status()
        return response.json()


    Image.MAX_IMAGE_PIXELS = 24_000_000
    with Image.open(ROOT / "source.png") as source:
        if source.width * source.height > Image.MAX_IMAGE_PIXELS:
            raise ValueError("Input image is too large")
        image = ImageOps.fit(ImageOps.exif_transpose(source).convert("RGB"), options.image_size)

    image_name = f"skyreels-{time.time_ns()}.png"
    (ROOT / "input").mkdir(exist_ok=True)
    image.save(ROOT / "input" / image_name)
    width, height = options.width, options.height
    if image.height > image.width:
        width, height = height, width

    graph = {}

    def node(kind, **inputs):
        identifier = str(len(graph) + 1)
        graph[identifier] = {"class_type": kind, "inputs": inputs}
        return [identifier, 0]

    model = node("UnetLoaderGGUF", unet_name="Skywork-SkyReels-V2-I2V-1.3B-540P-Q5_K_M.gguf")
    clip = node("CLIPLoader", clip_name="umt5_xxl_fp8_e4m3fn_scaled.safetensors", type="wan", device="cpu")
    vae = node("VAELoader", vae_name="wan_2.1_vae.safetensors")
    frame = node("LoadImage", image=image_name)
    vision = node("CLIPVisionLoader", clip_name="clip_vision_h.safetensors")
    vision_features = node("CLIPVisionEncode", clip_vision=vision, image=frame, crop="center")
    positive = node("CLIPTextEncode", clip=clip, text=options.prompt)
    negative = node("CLIPTextEncode", clip=clip, text=options.negative)
    conditioning, _ = node("WanImageToVideo", positive=positive, negative=negative, vae=vae,
                           clip_vision_output=vision_features, start_image=frame, width=width,
                           height=height, length=options.frames, batch_size=1)
    model = node("ModelSamplingSD3", model=model, shift=3.0)
    samples = node("KSampler", model=model, positive=[conditioning, 0], negative=[conditioning, 1],
                   latent_image=[conditioning, 2], seed=options.seed, steps=options.steps,
                   cfg=5.0, sampler_name="uni_pc", scheduler="simple", denoise=1.0)
    frames = node("VAEDecodeTiled", samples=samples, vae=vae, tile_size=256, overlap=64,
                  temporal_size=16, temporal_overlap=4)
    video = node("CreateVideo", images=frames, fps=24)
    save_node, _ = node("SaveVideo", video=video, filename_prefix=options.prefix, format="auto")

    with (ROOT / "skyreels-server.log").open("w", encoding="utf-8") as log:
        server = subprocess.Popen(
            [sys.executable, "-X", "faulthandler", "-u", "main.py", "--offline", "--listen", "127.0.0.1", "--port", str(options.port),
             "--lowvram", "--disable-dynamic-vram", "--reserve-vram", "1", "--disable-all-custom-nodes",
             "--whitelist-custom-nodes", "ComfyUI-GGUF", "--input-directory", str(ROOT / "input"), "--user-directory", str(ROOT / "user"), "--temp-directory", str(ROOT / "temp"), "--output-directory", str(OUTPUT)],
            cwd=COMFY, stdout=log, stderr=subprocess.STDOUT, env={**os.environ, "HF_HUB_OFFLINE": "1", "PYTHONDONTWRITEBYTECODE": "1"},
        )
        try:
            for _ in range(120):
                if server.poll() is not None:
                    raise RuntimeError("ComfyUI could not start. See work/skyreels-server.log.")
                try:
                    request("/system_stats")
                    break
                except requests.RequestException:
                    time.sleep(1)
            else:
                raise RuntimeError("ComfyUI startup timed out.")
            try:
                prompt_id = request("/prompt", {"prompt": graph})["prompt_id"]
            except requests.HTTPError as error:
                raise RuntimeError(error.response.text) from error
            print("Video uretiliyor...", flush=True)
            deadline = time.monotonic() + 480
            while server.poll() is None and time.monotonic() < deadline:
                history = request(f"/history/{prompt_id}").get(prompt_id)
                if history:
                    if not history["status"]["completed"]:
                        raise RuntimeError(json.dumps(history["status"]["messages"], ensure_ascii=False))
                    media = history["outputs"][save_node]
                    item = next(item for group in media.values() for item in group if "filename" in item)
                    print(OUTPUT / item["subfolder"] / item["filename"], flush=True)
                    return
                time.sleep(2)
            raise RuntimeError("ComfyUI exited during generation. See work/skyreels-server.log.")
        finally:
            if server.poll() is None:
                server.terminate()
                server.wait(timeout=15)
            (ROOT / "input" / image_name).unlink(missing_ok=True)


if __name__ == "__main__":
    (ROOT / "user").mkdir()
    (ROOT / "temp").mkdir()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    cinematic = len(sys.argv) > 5 and sys.argv[5] in ("9:16", "16:9")
    landscape = cinematic and sys.argv[5] == "16:9"
    width, height = (656, 368) if cinematic else (480, 272)
    size = (width, height) if landscape else (height, width)
    negative = (
        "flicker, wobbling architecture, warped columns, morphing faces, jump cuts, "
        "excessive camera shake, blur, cartoon, distorted limbs"
        if cinematic else "blurry, static, low quality, flicker, artifacts"
    )
    run(SimpleNamespace(width=width, height=height, frames=int(sys.argv[4]),
                        steps=24 if cinematic else 16, image_size=size, negative=negative,
                        seed=42, port=port, prefix="movement", prompt=sys.argv[3]))

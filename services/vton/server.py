#!/usr/bin/env python3
"""
LemariFit generative Virtual Try-On proxy (Python + GPU).

Round-trip for the APK:
  APK POST /tryon/multi (foto + baju) → GPU generate → JSON { imageUrl } → APK

Open-source diffusion engines (photorealistic — not cut-and-paste):
  1. Leffa        — franciszzj/Leffa (local GPU or HF ZeroGPU)
  2. IDM-VTON     — Nymbo/Virtual-Try-On, yisol/IDM-VTON
  3. OOTDiffusion — levihsu/OOTDiffusion

Local GPU: LEFFA_LOCAL_URL=http://127.0.0.1:7860 (see setup_local_gpu.sh / LOCAL_GPU.md)
"""

from __future__ import annotations

import base64
import io
import os
import tempfile
import traceback
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from PIL import Image

try:
    from gradio_client import Client, handle_file
except ImportError as exc:  # pragma: no cover
    raise SystemExit("Install services/vton/requirements.txt first") from exc

LEFFA_SPACE = os.environ.get("LEFFA_SPACE", "franciszzj/Leffa").strip()
LEFFA_LOCAL_URL = os.environ.get("LEFFA_LOCAL_URL", "").strip()
IDM_SPACES = [
    s.strip()
    for s in os.environ.get(
        "IDM_SPACES",
        "Nymbo/Virtual-Try-On,yisol/IDM-VTON",
    ).split(",")
    if s.strip()
]
OOT_SPACE = os.environ.get("OOT_SPACE", "levihsu/OOTDiffusion").strip()
DEFAULT_STEPS = int(os.environ.get("LEFFA_STEPS", "30"))
PORT = int(os.environ.get("VTON_PORT", "7861"))

app = FastAPI(title="LemariFit Generative VTON", version="1.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_clients: dict[str, Client] = {}


def get_client(target: str) -> Client:
    if target not in _clients:
        token = os.environ.get("HF_TOKEN", "").strip() or None
        _clients[target] = Client(target, hf_token=token) if token else Client(target)
    return _clients[target]


GarmentType = Literal["upper_body", "lower_body", "dresses"]


class TryOnRequest(BaseModel):
    personDataUrl: str
    garmentDataUrl: str
    garmentType: GarmentType = "upper_body"
    garmentDesc: str = "fashion garment"
    steps: int = Field(DEFAULT_STEPS, ge=20, le=50)
    seed: int = 42
    accelerate: bool = True


class MultiTryOnRequest(BaseModel):
    personDataUrl: str
    garments: list[dict] = Field(default_factory=list)
    steps: int = Field(DEFAULT_STEPS, ge=20, le=50)
    seed: int = 42
    accelerate: bool = True


def decode_to_temp_image(src: str, prefix: str) -> Path:
    if src.startswith("data:"):
        _, b64 = src.split(",", 1)
        raw = base64.b64decode(b64)
    elif src.startswith("http://") or src.startswith("https://"):
        import httpx

        r = httpx.get(src, timeout=60.0, follow_redirects=True)
        r.raise_for_status()
        raw = r.content
    elif Path(src).exists():
        raw = Path(src).read_bytes()
    else:
        raise ValueError("Unsupported image source")

    img = Image.open(io.BytesIO(raw)).convert("RGB")
    img.thumbnail((768, 1024), Image.Resampling.LANCZOS)
    fd, name = tempfile.mkstemp(prefix=prefix, suffix=".jpg")
    os.close(fd)
    path = Path(name)
    img.save(path, format="JPEG", quality=92)
    return path


def image_path_to_data_url(path: Path) -> str:
    img = Image.open(path).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def extract_path(gen) -> Path:
    if isinstance(gen, dict):
        path = gen.get("path") or gen.get("image")
        if isinstance(path, dict):
            path = path.get("path") or path.get("image")
    elif isinstance(gen, list) and gen:
        return extract_path(gen[0])
    else:
        path = gen
    if not path or not Path(str(path)).exists():
        raise RuntimeError("Model returned no image path")
    return Path(str(path))


def run_leffa(
    person_path: Path,
    garment_path: Path,
    garment_type: GarmentType,
    steps: int,
    seed: int,
    accelerate: bool,
) -> Path:
    client = get_client(LEFFA_LOCAL_URL or LEFFA_SPACE)
    result = client.predict(
        src_image_path=handle_file(str(person_path)),
        ref_image_path=handle_file(str(garment_path)),
        ref_acceleration=bool(accelerate),
        step=max(30, int(steps)),
        scale=2.5,
        seed=int(seed),
        vt_model_type="viton_hd",
        vt_garment_type=garment_type,
        vt_repaint=False,
        api_name="/leffa_predict_vt",
    )
    gen = result[0] if isinstance(result, (list, tuple)) else result
    return extract_path(gen)


def run_idm(
    person_path: Path,
    garment_path: Path,
    garment_desc: str,
    steps: int,
    seed: int,
) -> tuple[Path, str]:
    last_err: Exception | None = None
    for space in IDM_SPACES:
        try:
            client = get_client(space)
            result = client.predict(
                {
                    "background": handle_file(str(person_path)),
                    "layers": [],
                    "composite": None,
                },
                handle_file(str(garment_path)),
                garment_desc or "fashion garment",
                True,
                False,
                float(max(20, min(30, steps))),
                float(seed),
                api_name="/tryon",
            )
            gen = result[0] if isinstance(result, (list, tuple)) else result
            return extract_path(gen), space
        except Exception as exc:
            last_err = exc
            _clients.pop(space, None)
    raise RuntimeError(f"IDM-VTON failed: {last_err}")


def run_oot(
    person_path: Path,
    garment_path: Path,
    garment_type: GarmentType,
    steps: int,
    seed: int,
) -> Path:
    category = {
        "upper_body": "Upper-body",
        "lower_body": "Lower-body",
        "dresses": "Dress",
    }[garment_type]
    client = get_client(OOT_SPACE)
    result = client.predict(
        vton_img=handle_file(str(person_path)),
        garm_img=handle_file(str(garment_path)),
        category=category,
        n_samples=1.0,
        n_steps=float(max(20, min(40, steps))),
        image_scale=2.0,
        seed=float(seed),
        api_name="/process_dc",
    )
    return extract_path(result)


def run_generative(
    person_path: Path,
    garment_path: Path,
    garment_type: GarmentType,
    garment_desc: str,
    steps: int,
    seed: int,
    accelerate: bool,
    prefer_idm: bool = False,
) -> tuple[Path, str]:
    """prefer_idm=True for sequential layers — IDM preserves already-worn clothes better."""
    errors: list[str] = []
    order = ["idm", "leffa", "oot"] if prefer_idm else ["leffa", "idm", "oot"]

    for engine in order:
        try:
            if engine == "leffa":
                out = run_leffa(
                    person_path, garment_path, garment_type, steps, seed, accelerate
                )
                return out, "leffa"
            if engine == "idm":
                out, space = run_idm(
                    person_path, garment_path, garment_desc, steps, seed
                )
                return out, f"idm-vton:{space}"
            out = run_oot(person_path, garment_path, garment_type, steps, seed)
            return out, "ootdiffusion"
        except Exception as exc:
            errors.append(f"{engine}: {exc}")

    raise RuntimeError(" | ".join(errors))


@app.get("/health")
def health():
    return {
        "ok": True,
        "engines": ["leffa", "idm-vton", "ootdiffusion"],
        "space": LEFFA_LOCAL_URL or LEFFA_SPACE,
        "idmSpaces": IDM_SPACES,
        "mode": "local-gradio" if LEFFA_LOCAL_URL else "hf-space-open-source",
        "photorealistic": True,
    }


@app.post("/tryon")
def tryon(body: TryOnRequest):
    person_tmp: Path | None = None
    garment_tmp: Path | None = None
    try:
        person_tmp = decode_to_temp_image(body.personDataUrl, "person_")
        garment_tmp = decode_to_temp_image(body.garmentDataUrl, "garment_")
        out, engine = run_generative(
            person_tmp,
            garment_tmp,
            body.garmentType,
            body.garmentDesc,
            body.steps,
            body.seed,
            body.accelerate,
        )
        return {
            "imageUrl": image_path_to_data_url(out),
            "engine": engine,
            "garmentType": body.garmentType,
        }
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=503, detail=f"Generative try-on failed: {exc}") from exc
    finally:
        for p in (person_tmp, garment_tmp):
            if p and p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass


@app.post("/tryon/multi")
def tryon_multi(body: MultiTryOnRequest):
    if not body.garments:
        raise HTTPException(status_code=400, detail="Provide at least one garment")

    order = {"dresses": 0, "upper_body": 1, "lower_body": 2}
    garments = sorted(
        body.garments,
        key=lambda g: order.get(str(g.get("type", "upper_body")), 9),
    )

    current = body.personDataUrl
    applied: list[dict] = []
    person_tmp: Path | None = None
    garment_tmp: Path | None = None
    layer_index = 0

    try:
        for g in garments:
            data_url = g.get("dataUrl") or g.get("imageUrl")
            gtype = g.get("type") or "upper_body"
            desc = g.get("desc") or g.get("name") or "fashion garment"
            if not data_url:
                continue
            if gtype not in ("upper_body", "lower_body", "dresses"):
                gtype = "upper_body"

            person_tmp = decode_to_temp_image(current, "person_")
            garment_tmp = decode_to_temp_image(str(data_url), "garment_")
            # First layer: Leffa photoreal; later layers: IDM to keep prior clothes
            out, engine = run_generative(
                person_tmp,
                garment_tmp,
                gtype,  # type: ignore[arg-type]
                str(desc),
                body.steps,
                body.seed,
                body.accelerate,
                prefer_idm=layer_index > 0,
            )
            current = image_path_to_data_url(out)
            applied.append({"type": gtype, "engine": engine})
            layer_index += 1
            person_tmp.unlink(missing_ok=True)
            garment_tmp.unlink(missing_ok=True)
            person_tmp = garment_tmp = None

        if not applied:
            raise HTTPException(status_code=400, detail="No valid garments applied")

        return {
            "imageUrl": current,
            "engine": applied[-1]["engine"],
            "applied": applied,
        }
    except HTTPException:
        raise
    except Exception as exc:
        traceback.print_exc()
        raise HTTPException(status_code=503, detail=f"Generative multi try-on failed: {exc}") from exc
    finally:
        for p in (person_tmp, garment_tmp):
            if p and p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass


if __name__ == "__main__":
    import uvicorn

    print(
        f"LemariFit Generative VTON :{PORT} "
        f"(Leffa → IDM-VTON → OOTDiffusion) · {LEFFA_LOCAL_URL or LEFFA_SPACE}"
    )
    uvicorn.run(app, host="0.0.0.0", port=PORT)

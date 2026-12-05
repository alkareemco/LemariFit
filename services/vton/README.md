# LemariFit Generative VTON (open-source)

Photorealistic virtual try-on using open-source diffusion models — **not** cut-and-paste overlays.

## Engines (auto-fallback)

1. **Leffa** — [franciszzj/Leffa](https://huggingface.co/spaces/franciszzj/Leffa) / [GitHub](https://github.com/franciszzj/Leffa)
2. **IDM-VTON** — [Nymbo/Virtual-Try-On](https://huggingface.co/spaces/Nymbo/Virtual-Try-On), [yisol/IDM-VTON](https://huggingface.co/spaces/yisol/IDM-VTON)
3. **OOTDiffusion** — [levihsu/OOTDiffusion](https://huggingface.co/spaces/levihsu/OOTDiffusion)

## Run the proxy (this repo)

```bash
pip install -r services/vton/requirements.txt
python3 services/vton/server.py
# listens on :7861 — Express proxies /api/vton/*
```

Optional: set `HF_TOKEN` in the environment for higher ZeroGPU quota on Hugging Face Spaces.

## Local GPU install (optional)

```bash
./services/vton/setup_local_gpu.sh
# then:
#   cd services/vton/Leffa && source .venv/bin/activate && python app.py
#   LEFFA_LOCAL_URL=http://127.0.0.1:7860 python3 services/vton/server.py
```

This Cloud Agent VM has **no NVIDIA GPU**, so production generate uses the free HF Spaces ZeroGPU path.

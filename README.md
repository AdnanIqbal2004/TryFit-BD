# TryFit BD

A two-person capstone prototype for AI-generated upper-body virtual try-on. The React interface sends a person photo and a garment photo to FastAPI. The backend checks consent, validates images, queues inference, and temporarily stores the inputs and the preview. A user can delete the result from the form.

## Faculty demo

**Single localhost URL on Windows.** Install the backend into `backend/.venv` using the Windows development steps below. From the repository root, run `npm --prefix frontend ci`, then `npm --prefix frontend run build` and `./scripts/start-local-demo.ps1`. Open http://127.0.0.1:8014. FastAPI serves the built frontend, and local verification links use the same address. Use `-Port` if 8014 is occupied.

**Previously demonstrated in Colab:** CatVTON generated a 576 × 768 upper-body preview on a Tesla T4 using an automatic mask. The denoising progress bar showed about 16 seconds for one sample. Use the notebook to show the input photos, automatic mask, and final preview. The output is an AI-generated approximation.

**Offline demo:** Open **The fitting room → Try a sample** to compare the CatVTON demo's Simon portrait with the TryFit BD Colab cardigan result. The bundled WebP files use a resized [original CatVTON demo photo](https://huggingface.co/spaces/zhengchong/CatVTON/blob/24a6952918a8c6168b89ae32ad61e7e447e3987b/resource/demo/example/person/men/Simon_1.png) and the result cropped from the Colab capture. The sample assets are provided under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) for the academic demo.

**Web demo:** The CatVTON adapter is enabled when `TRYFIT_CATVTON_SOURCE` points to the authors' source checkout in an environment with working PyTorch CUDA and Detectron2. The model loads on the first request. Do one rehearsal to download weights and warm the model before presenting.

### Run the real API check in Colab

1. Open `tryfit_catvton_Test.ipynb` in Colab and select a T4 GPU. For the FastAPI check, run cells 1–5 and 11–15 to prepare CatVTON and its dependencies. To see the notebook-only walkthrough, run cells 1–20 in order.
2. From the repository root on the same revision as the notebook, run `git archive --format=zip -o TryFit-BD-demo-backend.zip HEAD backend`. Upload the ZIP directly to `/content` using the Colab Files sidebar. Cell 21 extracts the backend and installs it. If multiple demo ZIPs are present, check the printed backend folder to confirm which archive was selected.
3. In cell 19, leave the bundled sample selected or turn on `USE_OWN_IMAGES` and enter paths for your uploaded person and garment photos. Run cell 19. In cell 21, select `RUN_API_DEMO`, then run cells 21–23. The script signs in with a temporary demo account and checks upload, automatic masking, inference, polling, PNG retrieval, and deletion. The first job includes model loading.
4. Check for `API generation passed` in cell 22 and view the result in cell 23. Run cell 24 with `DOWNLOAD_RESULT` checked to download the PNG.

For the presentation, keep a permitted sample and its verified output saved locally as backup. If a GPU is unavailable, show the web workflow on Windows and demonstrate the actual AI result separately in Colab or using that saved output.

### Run the app on an NVIDIA GPU host

Use the same Python environment in which the notebook's CatVTON and Detectron2 imports pass. The source checkout uses [CatVTON Space revision 24a6952](https://huggingface.co/spaces/zhengchong/CatVTON/tree/24a6952918a8c6168b89ae32ad61e7e447e3987b).

Run from the repository root:

```bash
npm --prefix frontend ci
npm --prefix frontend run build
cd backend
python -m pip install -e .
export TRYFIT_CATVTON_SOURCE=/absolute/path/to/catvton-source
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000 on that machine. Select a clear front-facing person photo and a separate upper-body garment image, give consent, and click **Create preview**. Check the result, then use **Delete temporary images and start over**. A device that lacks a compatible GPU can run the interface and API in development mode with the model disabled.

### Backend merchant API and AMD runtime

The backend includes merchant registration/sign-in, email verification and password recovery, workspace memberships, API-key management, store records, job history, and workspace usage endpoints. SQLite is created at `data/tryfit.db` by default. For development without SMTP, action links are returned to the UI; configure SMTP before sending real verification or invitation emails. Store records are not Shopify/WooCommerce OAuth integrations, and billing is not included.

### Phone number sign-in

Customers and merchants can add an optional Bangladesh mobile number during sign-up and use it to sign in after email verification. Existing users can link a mobile number in **Account settings** using their current password. On the sign-in page, select **Phone number** and enter the linked number and password. Email still handles verification and recovery. Phone numbers are sign-in aliases and the app does not send SMS codes.

### Platform owner dashboard

Generate a private setup token with `python -c "import secrets; print(secrets.token_urlsafe(32))"`. Set it as `TRYFIT_PLATFORM_SETUP_TOKEN` in the server's private `.env` and restart the backend. Open `/#owner-setup?token=YOUR_TOKEN` on the app to create a dedicated platform owner account using an unregistered email address. The setup link works once per database. Remove the setting after setup and use `/#platform` for subsequent owner sign-ins.

The dashboard reports customer and merchant accounts, verification status, merchant workspaces, registered stores, and try-on request totals. The dedicated owner account is excluded from customer and merchant totals. A merchant workspace role or API key does not grant platform access. Owner password reset requires SMTP, including in development.

CatVTON detects AMD ROCm PyTorch through `torch.version.hip`. Set `TRYFIT_DEVICE=rocm` and configure `TRYFIT_CATVTON_SOURCE` on a supported GPU host. See [`docs/catvton.md`](docs/catvton.md) and run `python scripts/check_amd_runtime.py` in the GPU environment before installing CatVTON dependencies. AMD support has not been validated with the full CatVTON/DensePose stack; Windows support is especially limited.

### Windows development

From `backend`, run `py -3.11 -m venv .venv` if needed, then `.venv\Scripts\python.exe -m pip install -e ".[dev]"` and `.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000`. In a separate terminal from `frontend`, run `npm ci` and `npm run dev`. Vite forwards `/api` requests to port 8000.

## Verification

- Backend: `python -m pytest` from `backend` with the development dependencies installed.
- Frontend: `npm --prefix frontend run build` and `npm --prefix frontend run lint`.
- GPU: run the Colab API check above and inspect the preview.

The fitting room accepts uploaded garments and includes a Bangladesh Garment Rack with AI-generated sample photos of a drop-shoulder tee, kurti and casual shirt. File checks run in the browser before upload. The offline cardigan sample includes the original [CatVTON garment image](https://huggingface.co/spaces/zhengchong/CatVTON/blob/24a6952918a8c6168b89ae32ad61e7e447e3987b/resource/demo/example/condition/upper/21514384_52353349_1000.jpg) and an illustrative mask overlay. The model weights are published under [CC BY-NC-SA 4.0](https://huggingface.co/zhengchong/CatVTON). Keep private uploads, generated outputs, model weights and credentials out of Git.

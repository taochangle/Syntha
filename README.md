# Syntha - AI Video Orchestration Platform

Syntha is a monorepo platform designed for automated video creation, integrating LLM-based script optimization, ComfyUI image generation, and F5-TTS/Edge-TTS voice synthesis.

## 🏗 Project Architecture

```mermaid
graph TD
    A[syntha-app: Remix/Vite] -->|Optimizes Script| B[llm-service: Python/Ollama]
    A -->|Generates Assets| C[edge-tts-api: Python/Boto3]
    A -->|Renders Visuals| D[ComfyUI Node]
    C -->|Uploads| E[RustFS: S3 Compatible Storage]
    A -->|Coordinates| F[TaskCoordinator: Server-side]
    F -->|Final Synthesis| G[FFmpeg]
```

## 🛠 Tech Stack

### Frontend & Orchestration (`apps/syntha-app`)
- **Framework**: [Remix](https://remix.run/) (React) + Vite
- **Styling**: Tailwind CSS + Lucide React
- **Database**: SQLite (via Prisma)
- **State Management**: Server-side Loaders/Actions + Client-side Fetchers
- **Automation**: Playwright (Social Media Publishing)
- **Orchestration**: Custom `TaskCoordinator` using EventEmitters for real-time progress.

### AI Services (`apps/ai-services`)
- **Runtime**: Python 3.12+ managed by `uv`
- **API Framework**: FastAPI
- **LLM Service**: OpenAI SDK compatible (defaulting to Ollama)
- **TTS Service**: 
    - Edge-TTS for fast preview/synthesis.
    - Boto3 for S3-compatible object storage integration (RustFS).

### Infrastructure
- **Storage**: RustFS (S3-compatible) for hosting images, audio, and final videos.
- **Environment**: Centralized `.env` in the root directory.

## 🚀 Getting Started

### Prerequisites
- Node.js (v20+)
- Python (3.12+) with [uv](https://github.com/astral-sh/uv)
- FFmpeg installed in system PATH

### Installation
1. Clone the repository.
2. Install frontend dependencies:
   ```bash
   cd apps/syntha-app && npm install
   ```
3. Initialize the database:
   ```bash
   npx prisma db push
   ```

### Development
Use the unified startup script in the root directory to launch all services (Frontend + LLM + TTS) with **hot-reload** enabled for Python:
```bash
./dev.sh up
```
Services will be available at:
- **Frontend**: http://localhost:8102
- **LLM API**: http://127.0.0.1:8101
- **TTS API**: http://127.0.0.1:8100

## ⚙️ Configuration
The system can be configured via the **System_Core** settings page in the UI or by editing the root `.env` file:
- `COMFYUI_API`: ComfyUI endpoint (Default: `http://127.0.0.1:8200`)
- `EDGE_TTS_API`: TTS service endpoint (Default: `http://127.0.0.1:8100`)
- `LLM_API`: LLM optimizer endpoint (Default: `http://127.0.0.1:8101`)
- `RUSTFS_ENDPOINT`: Object storage endpoint

## 📂 Repository Structure
- `apps/syntha-app`: Remix application & business logic.
- `apps/ai-services/llm-service`: FastAPI wrapper for script optimization.
- `apps/ai-services/edge-tts-api`: FastAPI wrapper for voice synthesis & storage management.
- `.env`: Central configuration (Do not commit sensitive keys).
- `dev.sh`: Process manager for local development.

## 📝 Recent Updates
- Transitioned from local file system storage to **S3/RustFS Object Storage**.
- Implemented **dynamic configuration** storage in SQLite.
- Added **AI-powered optimization** for captions and image prompts.

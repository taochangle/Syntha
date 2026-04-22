import os
import uuid
import httpx
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Optional
import logging
from dotenv import load_dotenv
from pathlib import Path

# 1. 加载环境变量
env_path = Path(__file__).resolve().parents[3] / ".env"
load_dotenv(dotenv_path=env_path)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("syntha-media")

app = FastAPI(title="Syntha Media Service (MiniMax BGM)")

class BGMRequest(BaseModel):
    prompt: str
    model: str = "music-01"

@app.post("/generate_bgm")
async def generate_bgm(request: BGMRequest):
    api_key = os.getenv("MINIMAX_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="Missing MINIMAX_API_KEY environment variable")

    url = "https://api.minimaxi.com/v1/music_generation"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json"
    }
    payload = {
        "model": request.model,
        "prompt": request.prompt,
        "is_instrumental": True,
        "audio_setting": {"format": "mp3"}
    }

    try:
        logger.info(f"Generating BGM for prompt: {request.prompt}")
        async with httpx.AsyncClient(timeout=120.0) as client:
            response = await client.post(url, headers=headers, json=payload)
            response.raise_for_status()
            data = response.json()

            if data.get("base_resp", {}).get("status_code") != 0:
                error_msg = data.get("base_resp", {}).get("status_msg", "Unknown API error")
                logger.error(f"MiniMax API logic error: {error_msg}")
                raise HTTPException(status_code=500, detail=error_msg)

            # 返回 MiniMax 的原始音频 URL，由 Node.js 后端转存
            return {
                "audio_url": data["data"]["audio_url"],
                "duration": data.get("extra_info", {}).get("music_duration"),
                "status": "success"
            }

    except httpx.HTTPStatusError as e:
        logger.error(f"HTTP error occurred: {e.response.text}")
        raise HTTPException(status_code=e.response.status_code, detail=str(e))
    except Exception as e:
        logger.error(f"Unexpected error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
async def health():
    return {"status": "online", "service": "media-service"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8102)

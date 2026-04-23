import os
import uuid
import httpx
import tempfile
import binascii
import re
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
    model: str = "music-2.6"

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
        "output_format": "url", 
        "audio_setting": {
            "sample_rate": 44100,
            "bitrate": 256000,
            "format": "mp3"
        }
    }

    try:
        logger.info(f"Generating BGM with model {request.model} for prompt: {request.prompt}")
        async with httpx.AsyncClient(timeout=300.0) as client:
            response = await client.post(url, headers=headers, json=payload)
            response.raise_for_status()
            data = response.json()

            if data.get("base_resp", {}).get("status_code") != 0:
                error_msg = data.get("base_resp", {}).get("status_msg", "Unknown API error")
                raise HTTPException(status_code=500, detail=error_msg)

            # 智能提取音频 (MiniMax 有时把 URL 塞进 data.audio)
            audio_url = data.get("data", {}).get("audio_url")
            audio_raw = data.get("data", {}).get("audio")
            
            if not audio_url and audio_raw and audio_raw.startswith("http"):
                audio_url = audio_raw
                logger.info(f"MiniMax returned URL inside 'audio' field: {audio_url}")

            if audio_url:
                return {
                    "audio_url": audio_url,
                    "duration": data.get("extra_info", {}).get("music_duration", 0) / 1000,
                    "type": "url"
                }
            
            if audio_raw:
                # 只有非 URL 时才当做 Hex 处理
                import binascii
                import re
                logger.info(f"MiniMax returned raw Hex data, length: {len(audio_raw)}")
                hex_cleaned = re.sub(r'[^0-9a-fA-F]', '', audio_raw)
                if len(hex_cleaned) % 2 != 0:
                    hex_cleaned += "0"
                
                binary_data = binascii.unhexlify(hex_cleaned)
                file_name = f"syntha_bgm_raw_{uuid.uuid4()}.mp3"
                file_path = os.path.join(tempfile.gettempdir(), file_name)
                
                with open(file_path, "wb") as f:
                    f.write(binary_data)
                
                if len(binary_data) < 1000:
                    raise HTTPException(status_code=500, detail="Generated audio data too small")

                return {
                    "local_path": str(file_path),
                    "duration": data.get("extra_info", {}).get("music_duration", 0) / 1000,
                    "type": "raw"
                }
            
            raise HTTPException(status_code=500, detail="MiniMax returned no audio content")

    except Exception as e:
        logger.error(f"BGM Error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/health")
async def health():
    return {"status": "online", "service": "media-service"}

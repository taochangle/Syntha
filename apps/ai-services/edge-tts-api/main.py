import os
import uuid
import asyncio
import edge_tts
import boto3
from botocore.config import Config
from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel
from typing import Optional
import logging
from dotenv import load_dotenv
from pathlib import Path

# 1. 路径推导并加载根目录 .env
# apps/ai-services/edge-tts-api/main.py -> ../../../.env
env_path = Path(__file__).resolve().parents[3] / ".env"
load_dotenv(dotenv_path=env_path)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("syntha-tts")

app = FastAPI(title="Syntha TTS API (Boto3/RustFS)")

# 2. 初始化 Boto3 S3 客户端
def get_s3_client():
    endpoint = os.getenv("RUSTFS_ENDPOINT", "http://127.0.0.1:9000")
    access_key = os.getenv("RUSTFS_ACCESS_KEY", "admin")
    secret_key = os.getenv("RUSTFS_SECRET_KEY", "password")
    
    return boto3.client(
        's3',
        endpoint_url=endpoint,
        aws_access_key_id=access_key,
        aws_secret_access_key=secret_key,
        config=Config(s3={'addressing_style': 'path'}), # 必须使用 path 模式
        region_name='auto'
    )

class TTSRequest(BaseModel):
    text: str
    voice: Optional[str] = "zh-CN-XiaoxiaoNeural"

@app.get("/test_storage")
async def test_storage():
    """使用 Boto3 深度测试 RustFS：列出所有桶并尝试上传测试文件"""
    bucket_name = os.getenv("RUSTFS_BUCKET", "syntha-assets")
    s3 = get_s3_client()
    
    try:
        # 1. 列出所有存储桶
        logger.info("Boto3: Listing buckets...")
        response = s3.list_buckets()
        buckets = [b['Name'] for b in response.get('Buckets', [])]
        
        # 2. 尝试上传一个简单的测试文件
        test_key = "boto3_connection_test.txt"
        logger.info(f"Boto3: Uploading test file to {bucket_name}...")
        s3.put_object(
            Bucket=bucket_name,
            Key=test_key,
            Body="Verified from Python Boto3 Client!",
            ContentType="text/plain"
        )
        
        return {
            "status": "success",
            "message": "Boto3 Connection Verified",
            "buckets": buckets,
            "upload_test": f"File uploaded to {bucket_name}/{test_key}"
        }
    except Exception as e:
        logger.error(f"Boto3 Storage Error: {str(e)}")
        return {
            "status": "error",
            "message": str(e),
            "tip": "Ensure AccessKey/SecretKey are correct and RustFS is running."
        }

@app.post("/generate_audio")
async def generate_audio(request: TTSRequest):
    """生成音频并自动上传到 RustFS"""
    bucket_name = os.getenv("RUSTFS_BUCKET", "syntha-assets")
    file_id = str(uuid.uuid4())
    temp_local_path = f"/tmp/{file_id}.wav"
    remote_key = f"audio/{file_id}.wav"
    
    try:
        # A. 生成音频到临时文件
        communicate = edge_tts.Communicate(request.text, request.voice)
        await communicate.save(temp_local_path)
        
        # B. 使用 Boto3 上传到 RustFS
        s3 = get_s3_client()
        s3.upload_file(temp_local_path, bucket_name, remote_key, ExtraArgs={'ContentType': 'audio/wav'})
        
        # C. 销毁临时文件
        if os.path.exists(temp_local_path):
            os.remove(temp_local_path)
            
        # D. 返回 S3 URL
        endpoint = os.getenv("RUSTFS_ENDPOINT", "http://127.0.0.1:9000").rstrip('/')
        storage_url = f"{endpoint}/{bucket_name}/{remote_key}"
        
        return {"status": "success", "audio_path": storage_url}
    except Exception as e:
        if os.path.exists(temp_local_path): os.remove(temp_local_path)
        logger.error(f"TTS/Boto3 Error: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/voices")
async def get_voices():
    try:
        voices = await edge_tts.list_voices()
        output = []
        for v in voices:
            short_name = v.get("ShortName")
            friendly_name = v.get("FriendlyName", "")
            label = short_name.split("-")[-1].replace("Neural", "")
            clean_desc = friendly_name.split("-")[-1].strip() if "-" in friendly_name else friendly_name
            local_name = v.get("LocalName", label)
            if "zh-CN" in short_name:
                display_label = local_name.replace("Microsoft ", "").replace(" Online (Natural)", "").strip()
            else:
                display_label = label
            output.append({"id": short_name, "label": display_label, "gender": v.get("Gender", "Unknown"), "lang": v.get("Locale", "Unknown"), "desc": clean_desc})
        return output
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/preview")
async def preview_audio(voice: str, text: str = "音色试听预览。"):
    try:
        communicate = edge_tts.Communicate(text, voice)
        audio_data = b""
        async for chunk in communicate.stream():
            if chunk["type"] == "audio": audio_data += chunk["data"]
        return Response(content=audio_data, media_type="audio/mpeg")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/")
async def root(): return {"status": "online"}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8100)

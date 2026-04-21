import os
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Optional
import logging
from dotenv import load_dotenv
from pathlib import Path
from openai import OpenAI

# 1. 加载环境变量
env_path = Path(__file__).resolve().parents[3] / ".env"
load_dotenv(dotenv_path=env_path)

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("syntha-llm")

app = FastAPI(title="Syntha LLM Service (OpenAI SDK)")

# 2. 初始化 OpenAI 客户端 (指向 Ollama)
# 未来切换服务商只需修改环境变量即可
client = OpenAI(
    base_url=os.getenv("LLM_BASE_URL", "http://127.0.0.1:11434/v1"),
    api_key=os.getenv("LLM_API_KEY", "ollama"), # Ollama 不需要真实 Key，但 SDK 要求非空
)

MODEL_NAME = os.getenv("LLM_MODEL", "gemma4:2b")

class LLMRequest(BaseModel):
    content: str

async def generate_completion(system_prompt: str, user_content: str):
    try:
        logger.info(f"Requesting completion from model: {MODEL_NAME}")
        response = client.chat.completions.create(
            model=MODEL_NAME,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_content}
            ],
            temperature=0.7,
            max_tokens=500
        )
        return response.choices[0].message.content.strip()
    except Exception as e:
        logger.error(f"OpenAI SDK Call Failed: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/optimize_vocal")
async def optimize_vocal(request: LLMRequest):
    """优化语音文案"""
    system_prompt = "你是一个金牌配音文案专家。请将用户输入的中文短句优化为一段极具感染力、节奏感强的短视频配音文案。只输出优化后的结果，不要任何解释。"
    result = await generate_completion(system_prompt, request.content)
    return {"optimized_text": result}

@app.post("/generate_prompt")
async def generate_prompt(request: LLMRequest):
    """生成 ComfyUI 英文提示词"""
    system_prompt = "你是一个专业的 Stable Diffusion 提示词专家。根据用户的中文描述，生成高质量英文图片提示词。只输出英文词组内容，包含高质量标签，不要任何解释。"
    result = await generate_completion(system_prompt, request.content)
    return {"prompt": result}

@app.get("/health")
async def health():
    return {"status": "online", "engine": "openai-sdk", "model": MODEL_NAME}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8101)

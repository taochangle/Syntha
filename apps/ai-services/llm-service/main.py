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
    """优化/扩写语音文案"""
    system_prompt = """你是一个金牌配音文案专家。
    如果是简短的想法，请将其扩写成一段约 100-200 字、极具感染力、节奏感强的短视频配音文案。
    如果是已经完整的文案，请优化其遣词造句，使其更适合口播。
    只输出中文文案结果，不要任何解释。"""
    result = await generate_completion(system_prompt, request.content)
    return {"optimized_text": result}

@app.post("/translate_caption")
async def translate_caption(request: LLMRequest):
    """文案翻译 (中->英)"""
    system_prompt = "你是一个专业的翻译专家。请将以下中文视频文案翻译为地道的英文。只输出翻译后的英文结果，不要任何解释。"
    result = await generate_completion(system_prompt, request.content)
    return {"translated_text": result}

@app.post("/director_mode")
async def director_mode(request: LLMRequest):
    """导演模式：文案 -> 多行提示词"""
    system_prompt = """你是一个专业的 AI 视频导演。
    请根据用户提供的视频文案，拆解并生成 5-8 个连续的视觉画面描述词（Prompt）。
    要求：
    1. 每个 Prompt 占一行，总行数在 5-8 行之间。
    2. Prompt 必须是高质量的英文，包含画风（如 Cinematic, 4k）、构图、光影描述。
    3. 画面必须紧扣文案内容，且具有逻辑连续性。
    4. 只输出英文 Prompt 结果，每一行一个场景，不要任何解释，不要行号。"""
    result = await generate_completion(system_prompt, request.content)
    return {"prompts": result}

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

# Syntha - AI 视频创作工厂

Syntha 是一个集成了 ComfyUI、Edge-TTS 和 MiniMax 的全自动短视频生产系统。

## 🚀 快速开始

1. 启动所有后端服务与前端：
   ```bash
   ./dev.sh up
   ```

2. 访问前端：`http://localhost:8102`

## ⚠️ 关键架构约束 (必读)

### 1. 数据库唯一性
- **唯一数据源**：项目根目录下的 `dev.db` 是整个系统的唯一数据库文件。
- **严禁使用其他路径**：任何子目录（如 `apps/syntha-app/prisma/dev.db`）下的数据库文件均为误生成，应立即删除。
- **环境配置**：`.env` 文件中的 `DATABASE_URL` 必须指向根目录数据库。在执行 Prisma 指令时，务必注意当前工作目录。

### 2. 服务端口分配
- **TTS Service**: 8100
- **LLM Service**: 8101
- **Media (BGM) Service**: 8104
- **Frontend App**: 8102

## 🛠 开发维护

### 数据库迁移
如果你修改了 `schema.prisma`，请在 `apps/syntha-app` 目录下执行：
```bash
# 确保 DATABASE_URL 指向正确的位置
export DATABASE_URL="file:../../../dev.db"
npx prisma db push
```

### 增加音色或 BGM 
- 音色信息存储在 `Vocal` 表。
- 背景音乐由 MiniMax 异步生成并记录在 `Bgm` 表。

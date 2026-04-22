#!/bin/bash

# --- Get Absolute Path of Project Root ---
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"

# --- Configuration ---
LLM_PORT=8101
TTS_PORT=8100
MEDIA_PORT=8102
FRONTEND_PORT=8103
FRONTEND_DIR="$SCRIPT_DIR/apps/syntha-app"
LLM_DIR="$SCRIPT_DIR/apps/ai-services/llm-service"
TTS_DIR="$SCRIPT_DIR/apps/ai-services/edge-tts-api"
MEDIA_DIR="$SCRIPT_DIR/apps/ai-services/media-service"

# --- Logs & PIDs (Absolute Paths) ---
LOG_DIR="$SCRIPT_DIR/logs"
PID_DIR="$LOG_DIR/.pids"
mkdir -p "$PID_DIR"

LLM_LOG="$LOG_DIR/llm.log"
TTS_LOG="$LOG_DIR/tts.log"
MEDIA_LOG="$LOG_DIR/media.log"
FRONTEND_LOG="$LOG_DIR/frontend.log"

LLM_PID_FILE="$PID_DIR/llm.pid"
TTS_PID_FILE="$PID_DIR/tts.pid"
MEDIA_PID_FILE="$PID_DIR/media.pid"
FE_PID_FILE="$PID_DIR/fe.pid"

# --- Helper: Check Status ---
is_running() {
    local pid_file=$1
    if [ -f "$pid_file" ]; then
        local pid=$(cat "$pid_file")
        if ps -p "$pid" > /dev/null 2>&1; then
            return 0
        fi
    fi
    return 1
}

# --- Command: Status ---
check_status() {
    echo "--- Service Status ---"
    if is_running "$LLM_PID_FILE"; then echo "[RUNNING] LLM Service (Port $LLM_PORT)"; else echo "[STOPPED] LLM Service"; fi
    if is_running "$TTS_PID_FILE"; then echo "[RUNNING] TTS Service (Port $TTS_PORT)"; else echo "[STOPPED] TTS Service"; fi
    if is_running "$MEDIA_PID_FILE"; then echo "[RUNNING] Media/BGM Service (Port $MEDIA_PORT)"; else echo "[STOPPED] Media Service"; fi
    if is_running "$FE_PID_FILE"; then echo "[RUNNING] Frontend Service (Port $FRONTEND_PORT)"; else echo "[STOPPED] Frontend Service"; fi
}

# --- Command: Up ---
start_services() {
    echo "Starting services..."

    # 1. LLM
    if ! is_running "$LLM_PID_FILE"; then
        echo "-> Starting LLM (Port $LLM_PORT)..."
        cd "$LLM_DIR" || exit
        uv run uvicorn main:app --reload --host 127.0.0.1 --port $LLM_PORT > "$LLM_LOG" 2>&1 &
        echo $! > "$LLM_PID_FILE"
    fi

    # 2. TTS
    if ! is_running "$TTS_PID_FILE"; then
        echo "-> Starting TTS (Port $TTS_PORT)..."
        cd "$TTS_DIR" || exit
        uv run uvicorn main:app --reload --host 127.0.0.1 --port $TTS_PORT > "$TTS_LOG" 2>&1 &
        echo $! > "$TTS_PID_FILE"
    fi

    # 3. Media (BGM)
    if ! is_running "$MEDIA_PID_FILE"; then
        echo "-> Starting Media (Port $MEDIA_PORT)..."
        cd "$MEDIA_DIR" || exit
        uv run uvicorn main:app --reload --host 127.0.0.1 --port $MEDIA_PORT > "$MEDIA_LOG" 2>&1 &
        echo $! > "$MEDIA_PID_FILE"
    fi

    # 4. Frontend
    if ! is_running "$FE_PID_FILE"; then
        echo "-> Starting Frontend (Port $FRONTEND_PORT)..."
        cd "$FRONTEND_DIR" || exit
        PORT=$FRONTEND_PORT npm run dev > "$FRONTEND_LOG" 2>&1 &
        echo $! > "$FE_PID_FILE"
    fi

    echo ""
    echo "All services initiated. Logs in $LOG_DIR/"
}

# --- Command: Down ---
stop_services() {
    echo "Stopping services..."
    for pid_file in "$LLM_PID_FILE" "$TTS_PID_FILE" "$MEDIA_PID_FILE" "$FE_PID_FILE"; do
        if [ -f "$pid_file" ]; then
            pid=$(cat "$pid_file")
            echo "-> Killing process $pid..."
            pkill -P "$pid" > /dev/null 2>&1
            kill "$pid" > /dev/null 2>&1
            rm "$pid_file"
        fi
    done
    echo "Done."
}

# --- Main Logic ---
case "$1" in
    up) start_services ;;
    down) stop_services ;;
    status) check_status ;;
    *)
        echo "Usage: ./dev.sh {up|down|status}"
        exit 1
        ;;
esac

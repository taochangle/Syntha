import { EventEmitter } from "events";

declare global {
  var __emitter: EventEmitter | undefined;
}

// 确保在开发环境下热更新后依然使用同一个 emitter 实例
export const emitter = global.__emitter || new EventEmitter();

if (process.env.NODE_ENV !== "production") {
  global.__emitter = emitter;
}

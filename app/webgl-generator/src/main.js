import {installWebglGeneratorHealthMonitor, recordStartupFailure} from "./runtime/health-monitor.js";
import {initializeVueStateBridge} from "./ui/vue/state-bridge.js";
import {failStartupLoading, startupFailureMessage, updateStartupLoadingStatus} from "./ui/startup-loading.js";
import {loadUserVisualThemes} from "./runtime/visual-theme-storage.js";
import WebGlStartupWorker from "./renderer/webgl-startup-worker.js?worker&inline";
import WebGlStartupFileWorker from "./renderer/webgl-startup-worker.js?worker";
import "./styles.css";
import "./panel-theme.css";

const healthMonitor = installWebglGeneratorHealthMonitor(document);

function startWebGlWarmup() {
  if (typeof OffscreenCanvas !== "function" || typeof Worker !== "function" || !globalThis.AbortSignal?.timeout) return;
  const deadline = AbortSignal.timeout(3200);
  let worker;
  const attempt = Factory => new Promise((resolve, reject) => {
    worker = new Factory();
    const timeout = () => resolve(null);
    deadline.addEventListener("abort", timeout, {once: true});
    worker.onmessage = event => {
      deadline.removeEventListener("abort", timeout);
      resolve(event.data);
    };
    worker.onerror = event => {
      event.preventDefault();
      deadline.removeEventListener("abort", timeout);
      reject(event);
    };
  });
  // 禁止内联脚本时仍可能允许同源文件。两条路径共享启动期限，不支持离屏绘制就走正式画布。
  const ready = attempt(WebGlStartupWorker).catch(() => {
    worker?.terminate();
    if (!deadline.aborted) return attempt(WebGlStartupFileWorker);
  }).catch(() => null);
  return {ready, deadline, terminate: () => worker?.terminate()};
}

function yieldStartupPaint(deadline, slowReadback) {
  if (deadline.aborted || document.visibilityState !== "visible" || typeof requestAnimationFrame !== "function") return;
  // 首次图形初始化可能积压了开屏合成帧。只在读回已超出一帧时让动画保留当前位置。
  const screen = document.getElementById("app-loading-screen");
  const running = slowReadback ? (screen?.getAnimations?.({subtree: true}) ?? []).filter(a => a.playState === "running") : [];
  for (const animation of running) animation.pause();
  return new Promise(resolve => {
    const finish = () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", finish);
      deadline.removeEventListener("abort", finish);
      for (const animation of running) if (animation.playState === "paused") animation.play();
      resolve();
    };
    document.addEventListener("visibilitychange", finish, {once: true});
    deadline.addEventListener("abort", finish, {once: true});
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(finish); });
  });
}

async function startGenerator() {
  const warmup = startWebGlWarmup();
  try {
    updateStartupLoadingStatus(document, "正在展开地图画卷");
    loadUserVisualThemes(window.localStorage);
    await new Promise(resolve => setTimeout(resolve, 0));
    initializeVueStateBridge(document);
    await new Promise(resolve => setTimeout(resolve, 0));
    // 大型编辑运行时在独立任务求值，避免与入口和 Vue 桥接连续占用主线程。
    let createGeneratorApp;
    try {
      ({createGeneratorApp} = await import("./runtime/app.js"));
    } catch (error) {
      const message = String(error?.message || "");
      window.__webglGeneratorModuleFailure ||= {
        source: message.match(/https?:\/\/\S+/)?.[0] || "app-runtime",
        reason: /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed/i.test(message)
          ? "module-load" : "module-execution",
        errorName: error?.name || "Error"
      };
      throw error;
    }
    if (warmup) {
      const result = await warmup.ready;
      if (result?.ready) await yieldStartupPaint(warmup.deadline, result.slowReadback);
    }
    await createGeneratorApp(document, {healthMonitor});
  } catch (error) {
    const moduleFailureMessage = window.__webglGeneratorModuleFailure
      ? window.__webglGeneratorReportModuleFailure?.()
      : null;
    if (!moduleFailureMessage) {
      recordStartupFailure(document, error);
      failStartupLoading(document, error);
    }
    const status = document.getElementById("app-status");
    if (status) status.textContent = moduleFailureMessage || startupFailureMessage(error);
    const loading = document.getElementById("generation-loading");
    const loadingText = document.getElementById("generation-loading-text");
    if (loadingText) loadingText.textContent = "星图失序";
    if (loading) loading.hidden = false;
    console.error(error);
  } finally {
    warmup?.terminate();
  }
}

void startGenerator();

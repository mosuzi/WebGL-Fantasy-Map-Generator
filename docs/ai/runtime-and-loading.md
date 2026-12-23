# 运行时与地图加载

## 浏览器运行时

页面内使用 `window.webglGeneratorApi`。先调用 `info.version()`、`info.capabilities()`、`info.mapSummary()`；用 `info.describe(method)` 获取输入输出 schema、业务 code、副作用、确认与稳定等级。`window.api` 只是兼容别名。需要当前 selection、相机定位、画面导出、浏览器保存或编辑事务时才选择浏览器运行时。

浏览器 API 依赖 BrowserRuntimeHost 所持有的 document、renderer、相机、下载、历史和 UI action。普通只读数据并不要求开启开发模式；`debug.enable()` 只打开开发 UI，`debug.snapshot / dumpState / renderer / health` 返回运行与渲染诊断，不是地图事实的唯一来源。

### 显示偏好

用 `await api.layers.setMapEdgeFade(true)` 开启整图外框柔化。用 `await api.layers.setStateBorderBlend({enabled: true, widthWorld: 7, strength: 0.25})` 调整国界晕染，仅在国家视图可见。可传部分字段，至少传一项。开关使用布尔值，宽度为 1～24 个地图单位，强度为 0～1。未知字段、错误类型和越界值会返回 `invalid_argument`，整次修改不生效。

两项沿用当前浏览器的全局偏好，不进入地图撤销历史。调用前可保存 `api.layers.get().data.display`，成功后用返回的 `data.display` 核对。临时调整结束时分别传回原先的 `mapEdgeFade` 和 `stateBorderBlend`。

### 内置地图模板

`generate.listMapTemplates()` 枚举 16 个离线模板，`generate.getMapTemplate(templateId)` 返回范围、版本、推荐规模、历史年代、来源与资源摘要；两者只读且不会提前加载模板资源。创建前先读取详情，再调用 `generate.createFromTemplate({templateId, cellsTarget, seed, confirm:true})`。创建会替换当前地图，因此必须显式确认；成功后得到普通可编辑地图，模板来源只保留在 metadata，不会持续覆盖后续编辑。资源校验或加载失败时当前地图、revision 和历史保持不变。

## 无头运行时

Node 模块：

```js
import {readFile} from "node:fs/promises";
import {createHeadlessMapApi, loadHeadlessMapDocument} from "./app/webgl-generator/src/runtime/headless-map-api.js";

const document = loadHeadlessMapDocument(await readFile("map.webgl-map.json", "utf8"));
const api = createHeadlessMapApi(document);
console.log(api.info.mapSummary());
```

CLI：

```powershell
node --no-warnings .\tools\webgl-generator-headless-api.mjs .\map.webgl-map.json info.mapSummary
node --no-warnings .\tools\webgl-generator-headless-api.mjs .\map.webgl-map.json.gz analysis.describeRegion '[{"kind":"state","id":3}]'
```

CLI 的第三个参数始终是“参数数组”的 JSON。输出永远是一行 JSON；成功为 `{ok:true,data,metadata}`，失败为 `{ok:false,error,metadata}`。metadata 包含 `runtime=headless`、method、sourceChecksum 和 `mutates=none`。

## 连接当前标签页

启动只监听本机回环的桥服务：

```powershell
pnpm run start:ai-bridge
```

终端会输出配对令牌。打开地图的开发模式，在“AI 调试”区输入令牌并视觉点击“开启 AI 调试”；主桥此时才懒加载，连接默认只读。外部调用：

```powershell
node --no-warnings .\tools\webgl-generator-ai-bridge-cli.mjs status --token <令牌>
node --no-warnings .\tools\webgl-generator-ai-bridge-cli.mjs call info.mapSummary '[]' --token <令牌>
node --no-warnings .\tools\webgl-generator-ai-bridge-cli.mjs call analysis.describeRegion '[{\"kind\":\"state\",\"id\":3}]' --token <令牌>
```

写请求还必须在页面开启本次地图写权限，并提供唯一 `--request-id` 和预检时得到的 `--expected-revision`；metadata 标记 `requiresConfirm` 的方法会停在页面等待逐次批准。刷新会生成新 pageSession 并自动恢复只读连接，旧写权限和待确认请求不继承；断开并忘记会清除本次浏览器会话的恢复信息。

## 格式、迁移与不变性

- `.webfmg` 使用 gzip 压缩的 v3 二进制容器。文档和地图 schema 版本见[逐版兼容契约](../architecture/save-version-compatibility.md)。完整 JSON、旧 gzip JSON 和浏览器 plain / gzip-base64 包装按内容识别。
- 浏览器手动保存优先采用压缩二进制记录，兼容旧包装；完整存档和浏览器恢复均不保存或恢复本次编辑历史栈。现行实现依据为 `map-file-io.js`、`webfmg-v3-container.js` 和 `browser-map-storage.js`。
- `parseMapDocument` 先解包、逐版本迁移和补齐旧字段，再校验地图。读取失败时保留原记录，禁止把读取错误当成首次使用。
- 无头运行时不访问 DOM、renderer、相机、浏览器存储或网络，不创建历史，也没有任何写方法。
- 读取前后应比较输入文件哈希或地图 checksum；分析不能改变原文件。
- 旧图归一化是内存读取兼容，不等于已经覆盖旧文件。
- 完整压缩存档经受控桥传输时仍有明确有界上限；大结果走已鉴权页面回传，不能通过放开无限请求体解决。导入会替换 documentId 并把 revision 归零，调用方必须重新读取地图身份。

需要修改离线文件时使用独立 `createHeadlessWriteSession` 或 `tools/webgl-generator-headless-write.mjs`，不要向只读 API 注入写能力。写会话的完整 inspect/apply、revision、幂等、回滚和安全输出约束见 [`safe-change-boundaries.md`](./safe-change-boundaries.md)。

## 选择建议

仅分析存档时优先无头；需要观察画面或实际编辑时用浏览器；外部 AI 连接当前标签页时使用受控桥，不开放远程调试端口，也不执行任意 JavaScript。

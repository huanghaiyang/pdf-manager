# 墨读 · 本地 PDF 书房（Vue 3 + PixiJS）

一个跑在本机的 PDF 管理与阅读工具。选择磁盘文件夹即可递归扫描入库，阅读画布由 **PixiJS** 渲染（连续滚动、缩放、页面纹理），解析与文字层交给 **pdf.js**；高亮 / 划线 / 重点 / 笔记直接落在页面上，书库索引、阅读进度与批注全部保存在项目内的本地文件里。

![书库](docs/library.png)

![阅读器](docs/reader.png)

![双页对开](docs/spread.png)

![页面缩略图](docs/thumbs.png)

![专注模式](docs/focus.png)

![文本选择与 AI 助手](docs/ai.png)

## 功能

- **文件夹扫描**：调用系统文件夹选择框，或直接粘贴路径（如 `D:\量子力学教材合集`）；递归扫描（默认 6 层），忽略隐藏目录，按一级子目录自动分组
- **书库管理**：PDF 首页封面缩略图并**落盘缓存**（`data/covers/`，按路径+大小+修改时间失效），阅读进度条、收藏、筛选（全部 / 在读 / 未读 / 收藏 / 有批注）、书名搜索、网格 / 列表切换、多种排序
- **PixiJS 阅读器**：连续页画布，滚轮滚动、拖拽平移、`Ctrl+滚轮` 或**双击画布**以光标为锚缩放、适应宽度 / 适应整页、页码跳转、右侧滚动条拖拽、按需渲染与纹理回收（大文档不吃内存）
- **阅读记忆**：每本书单独记住页码、页内位置与缩放比例，下次打开直接回到上次读到的位置；返回书库或关闭时立即写盘
- **单页 / 双页对开**：一键切换（`D`），第 1 页单独居右，其后 2-3、4-5 成对排布，缩放、划线、批注在两种版式下坐标一致
- **页面缩略图**：右侧「缩略」页签按滚动懒加载全书缩略图，当前页高亮并自动滚动到视野内，点击即跳页
- **专注模式**：`F` 一键隐藏顶栏、书架与侧栏，只留书页；再次按下或 `Esc` 退出，并恢复原来的侧栏状态
- **目录与检索**：读取 PDF 内嵌书签生成目录；逐页提取文字层做全文检索（上限 200 条），点击结果跳页并高亮原文
- **快捷键盘与帮助**：`?` 打开快捷键总览（阅读 / 批注 / 书库三栏），`/` 直接聚焦书库搜索框
- **划线批注**：高亮 / 划线 / 重点 / 备注四种形态，拖选文字会**自动吸附到文字行**，多行选区按首行、末行裁切；可直接写笔记，页面显示笔记圆点，右侧栏汇总，点击定位
- **文本选择与 AI 助手**：浏览模式下直接用鼠标在页面上拖选文字（金色高亮），弹出浮动操作条：解释 / 翻译 / 总结 / 追问；回答在右侧 AI 页签里**流式输出**，可复制或一键存为笔记。按住 `Shift` 拖拽或中键拖拽仍是平移，页面空白处拖拽也还是平移
- **任意 OpenAI 兼容端点**：OpenAI、DeepSeek、通义千问（DashScope 兼容模式）、Moonshot、本地 Ollama / vLLM 等，只要填 Base URL、模型名与 API Key。Key 只落在本机 `data/ai.json`，接口不会回传完整 Key
- **纸张模式**：原纸 / 暖黄 / 夜间。色彩映射在页面位图渲染阶段完成，夜间为反色，批注颜色不受影响
- **本地数据**：`data/library.json` 原子写入 + 防抖保存，断电或刷新不丢书库与笔记
- **界面**：深 / 浅主题、宋体标题、墨金配色，全键盘可用

## 快捷键

| 按键 | 作用 |
| --- | --- |
| `←` / `→` | 上一页 / 下一页（双页时按对步进） |
| `+` / `-` | 放大 / 缩小 |
| 双击画布 | 100% ⇄ 200% 以光标为中心缩放 |
| `0` | 适应宽度 |
| `D` | 切换单页 / 双页对开 |
| `F` | 进入 / 退出专注模式 |
| `?` | 打开快捷键帮助 |
| `/` | 聚焦书库搜索框 |
| `H` / `U` / `E` / `N` | 切到高亮 / 划线 / 重点 / 备注并进入划线模式 |
| `Esc` | 关闭帮助 / 退出专注 / 关闭批注浮窗 / 取消文字选区 |

## 大模型接入库选型

按 GitHub 仓库 star 数实测（2026-12-13，GitHub REST API）：

| 仓库 | Star | 定位 |
| --- | ---: | --- |
| `ollama/ollama` | 190,048 | Go 写的本地模型运行时，不是 Node 接入 SDK |
| `huggingface/transformers` | 169,778 | Python 模型框架 |
| `langchain-ai/langchain` | 150,729 | Python Agent / RAG 框架 |
| `BerriAI/litellm` | 65,024 | Python 统一代理，可做 OpenAI 协议网关 |
| `run-llama/llama_index` | 53,243 | Python 数据框架 |
| **`vercel/ai`（Vercel AI SDK）** | **28,531** | **TypeScript 原生 AI Toolkit** |
| `langchain-ai/langchainjs` | 18,395 | LangChain 的 JS 版本 |
| `openai/openai-node` | 11,313 | 官方 OpenAI SDK，仅绑定一家协议 |

结论：前四个是高星项目，但都不是“Node 侧接大模型”的库。本项目是 Vue + TypeScript，选 **Vercel AI SDK**（`ai` + `@ai-sdk/openai`）：

- 原生 TypeScript，`streamText().textStream` 直接拿到增量文本，服务端 SSE 转发只需十几行
- 通过 `createOpenAI({ baseURL })` 兼容所有 OpenAI 协议端点，换模型只改配置
- 依赖轻，不需要引入 LangChain 的整套抽象

服务端只负责持 Key 与转发，浏览器永远拿不到 API Key。

### 配置模型

1. 打开任意书，点顶部工具栏的 ✦（或右侧 AI 页签）
2. 填 Base URL、模型名、API Key，例如：
   - OpenAI：`https://api.openai.com/v1` + `gpt-4o-mini`
   - DeepSeek：`https://api.deepseek.com/v1` + `deepseek-chat`
   - 本地 Ollama：`http://127.0.0.1:11434/v1` + `qwen2.5:7b`（Key 随便填）
3. 保存后拖选文字 → 解释 / 翻译 / 总结，或在输入框继续追问

## 快速开始

```bash
npm install
npm run dev      # 开发：Vite http://127.0.0.1:5179，API 5180
npm run build
npm start        # 生产：单端口 http://127.0.0.1:5180
```

也可以直接双击 **`启动墨读.cmd`**：首次运行会自动安装依赖、构建前端，然后打开 `http://127.0.0.1:5180`。

第一次使用点击「选择文件夹」，选中 PDF 所在目录即可。示例：`D:\量子力学教材合集`。

## 目录结构

```
server/                 本地服务（Express）
  index.mjs             扫描、PDF Range 流、书库读写、文件夹选择、pdf.js 字体资源
  scripts/pick-folder.ps1  系统文件夹选择框
src/
  pixi/PdfView.ts       PixiJS 阅读视口：布局、纹理、缩放、批注绘制、框选交互
  pdf/pdfjs.ts          pdf.js 封装（CMap / 标准字体，保证中文 PDF 正常渲染）
  pdf/textLayout.ts     文字行提取、选区吸附、检索矩形
  pdf/thumbnails.ts     封面缩略图（懒加载 + 并发队列）
  stores/               Pinia：书库、阅读器、UI、AI 助手
  components/            界面组件（阅读器、缩略图、AI 面板、快捷键帮助等）
data/library.json       书库数据：来源目录、文档、进度、批注、设置
data/ai.json            模型配置（Base URL / 模型 / API Key，已 gitignore）
data/covers/            封面缓存（按文件路径 + 大小 + 修改时间生成键）
docs/                   界面截图
```

## 本地接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/library` | 读取书库 |
| POST | `/api/library` | 整体保存书库（原子写入） |
| POST | `/api/scan` | 扫描文件夹 `{ path }` |
| POST | `/api/pick-folder` | 拉起系统文件夹选择框 |
| GET | `/api/pdf?path=` | 输出 PDF，支持 Range；仅允许已添加目录内的文件 |
| GET | `/api/cover?path=` | 读取封面缓存，未命中返回 404 |
| POST | `/api/cover` | 前端渲染封面后回传 JPEG dataURL，落盘缓存 |
| POST | `/api/reveal` | 在资源管理器中定位文件 |
| GET | `/api/ai/config` | 读取模型配置（不返回完整 Key，只回传后四位） |
| POST | `/api/ai/config` | 保存模型配置 `{ baseURL, model, apiKey, clearKey }` |
| POST | `/api/ai/chat` | 选中文字 + 任务/追问，SSE 流式返回 `{ delta }` |

## 说明与限制

- **扫描件**：没有文字层的 PDF 无法做文字吸附、文本选择与全文检索，此时划线会退化为区域批注，模型也无法读到原文；会在选区时静默失败，可改用 OCR 后的 PDF
- **AI 依赖网络**：模型请求由本地服务转发到所填 Base URL，离线时只能用本地 Ollama 之类的端点；回答内容由模型生成，需自行核对
- **API Key 安全**：Key 以明文存于 `data/ai.json`（已加入 `.gitignore`），接口只回传末四位；不要把该文件提交或分享
- **WebGL**：阅读画布依赖 PixiJS 的 WebGL 渲染器，浏览器需支持 WebGL2/WebGL
- **文件夹选择框**只适用于 Windows（PowerShell + System.Windows.Forms）；其他系统可直接粘贴路径
- 服务只监听 `127.0.0.1`，不对外提供访问；`/api/pdf` 只放行已添加目录下的文件
- 删除文件夹只会移除书库记录与批注，不会动磁盘上的 PDF
# 本版本优化

- 优化本地启动与页面加载，提供带图标的 Windows 桌面入口和随主题变化的窗口，移除小程序二维码提示。
- 补充雅思等本地词库、词典和阅读资料，修复查词与例句发音。
- 修复窗口失焦样式、TTS 音色选择和学习进度恢复，支持可选的在线自然语音与离线回退。
- 复习拼写改为整词判定，支持空格提交（默认）或输入完成后自动判定。

## TypeWords

用于单词与文章练习的本地部署版本，基于 [原作者仓库](https://github.com/zyronon/TypeWords)。**详细功能请查看原作者仓库。**

## 使用

- 已部署的 Windows 环境：双击桌面 **TypeWords** 快捷方式。
- 开发运行：准备 Node.js 24 和 pnpm，执行 `pnpm install`、`pnpm dev`，访问 <http://localhost:5567/words>。

部署、数据导出与同步说明见 [LOCAL-DEPLOYMENT.txt](LOCAL-DEPLOYMENT.txt)。

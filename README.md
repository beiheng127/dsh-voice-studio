# 大肥鱼歌房 · DSH Voice Studio

给 DeepSeek Harness（DSH）用的一块本地「歌房」插件：找歌、试听、开唱（本地 RVC 翻唱）、歌词跟唱、语音合成，都在一个蓝白配色的面板里。

- 歌房：所有翻唱过的歌，按成品/原声分组，成品一键播放
- 找歌：网易云音乐搜索（默认）/ B 站视频搜索；音频、封面、时间轴歌词一起下
- 开唱：下载 → 分离人声 → RVC 翻唱 → 混音，后台跑、可以离开页面
- 跟唱：时间轴歌词逐句高亮
- 说话：edge-tts 一句话语音，带音色和情绪；还能选 RVC 音色给这句话「换声」（大肥鱼原声、爱弥斯、柯莱塔、芙宁娜等）

## 界面入口

装好之后，DSH Web 界面右上角多一个「🎤 大肥鱼歌房」浮动按钮，点开就是这个面板。顶部四个页签：歌房 / 找歌 / 说话 / 音色。

## 安装到另一台 DSH

```powershell
git clone https://github.com/beiheng127/dsh-voice-studio.git "$env:USERPROFILE\.dsh\plugins\dsh-voice-studio"
cd "$env:USERPROFILE\.dsh\plugins\dsh-voice-studio"
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

`install.ps1` 做三件事：把插件目录以 `link:` 方式挂进当前 DSH profile 的 `package.json`、把 `@local/dsh-voice-studio` 加进 `dsh.profile.bundles`、跑一次 `pnpm install`。完事重启 DSH，悬浮按钮就出来了。

手动安装等价于在 `~/.dsh/profiles/<profile>/package.json` 里：

```json
"dependencies": {
  "@local/dsh-voice-studio": "link:C:/Users/<you>/.dsh/plugins/dsh-voice-studio"
},
"dsh": {
  "profile": {
    "bundles": ["@local/dsh-voice-studio"]
  }
}
```

然后再 `pnpm install`。

## 运行环境

| 东西 | 说明 |
| --- | --- |
| DeepSeek Harness | Web 桌面版，带 client 插件能力 |
| Node.js | DSH 自带即可 |
| Python 3.11 | 运行 `python/voice_studio_server.py` 的 worker，需要 `edge-tts`（说话页签用）；RVC 换声需要 `torch` / `torchaudio` / `soundfile` / `librosa` |
| ffmpeg | 音视频转码；可用 `FFMPEG_PATH` 指定，没装会找 `imageio-ffmpeg` 自带的 |
| RVC 环境 | 仅「开唱」需要：一份带 `tmp_sing_any.py` 的 RVC 工作目录、可用的音色模型、`demucs`（分离人声） |

插件会在后台自动拉起 worker（默认端口 8791，可用 `VS_PORT` 改）；可用环境变量：

- `VOICE_STUDIO_PYTHON`：指定 worker 的 Python 解释器
- `FFMPEG_PATH`：指定 ffmpeg.exe
- `VS_PORT`：worker 端口，默认 8791

翻唱脚本路径默认指向本机的 RVC 目录；换机器时改 `python/voice_studio_server.py` 顶部的 `RVC`、`WS` 常量即可。

## 修过什么（这一版）

- **歌词不傻填**：网易云时间轴歌词优先；没有就 LRCLIB 按歌名 + 歌手 + 时长匹配；英文歌不再硬套中文字幕；实在找不到就明确显示「没找到歌词」，并在那儿给「重新找词」按钮手动填歌名/歌手再找一次
- **进度条可以拖到任意位置**：worker 支持 HTTP Range（206），播放器用真正的 `<audio>` 元素 + 原生进度条，另外带 −10s / +10s
- **封面不再独占屏幕**：找歌结果里的封面限宽限高，歌名和按钮不会被挤出去
- **B 站歌开唱不再报「找不到指定的文件」**：补齐 ffmpeg 查找逻辑，Windows 下没有系统 ffmpeg 时走 imageio-ffmpeg；修掉 worker 的重复启动和端口占用
- **开唱不会从头再来一遍**：断点续跑，已转好的片段直接复用，单独一份「再唱一版」
- **成品区更好用**：一行一个成品，直接播放；「外部打开」用系统播放器放；「打开成品文件夹」定位到文件
- **说话页支持 RVC 换声**：选基础声线（edge-tts）后，可再选一个 RVC 音色做换声试听；不选就是原声。换声失败的报错会直接显示，原声播报不受影响

- **说话情绪扩展**：情绪从 6 种扩到 16 种（撒娇/傲娇/兴奋/温柔/吐槽/委屈/元气/慵懒/疲惫/害羞/生气/耳语/哽咽/敷衍/播音/神秘），各有语速和音高；顺带修掉 `--rate -4%` 被 argparse 当选项的报错（改成 `--rate=-4%`）
- **翻唱加了 5 种唱法**：原声 / 深情 / 空灵 / 元气 / 伤感，改 RVC 的变调、共鸣和混响；已转好的片段按唱法分开缓存，换唱法不重头等

## 已知限制

- 歌词来自公开数据源，冷门歌/翻唱版本可能匹配不到或被标错，可以用「重新找词」手动纠正
- 翻唱依赖本机 RVC 与 demucs 模型，第一次用要联网下模型
- 网易云/B 站接口是公开接口，偶发限流属于正常现象
- worker 一个端口只跑一份，DSH 重启后会自动重新拉起

## 目录

```
dsh-voice-studio/
├─ index.js              DSH 主进程侧：启动 worker、代理请求
├─ client.js             前端面板（歌房/找歌/说话/音色、播放器、歌词高亮）
├─ cordis.patch.yml      插件挂载声明
├─ package.json
├─ install.ps1           一键装进本机 DSH profile
└─ python/
   ├─ voice_studio_server.py   HTTP worker：搜索、下载、翻唱任务、歌词、TTS
   └─ tts_rvc.py              把 TTS 音频过一遍 RVC 换声
```

MIT License


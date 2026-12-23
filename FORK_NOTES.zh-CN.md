# Navidrome Music Tesla · 媒体控制修改版

本项目是非官方 MIT 修改版，上游为
[jwsky/navidrome-music-tesla](https://github.com/jwsky/navidrome-music-tesla)，基线提交为
`d21426b22021420520c2bb9b4aad50b65888e478`（2026-11-20）。原项目的 `LICENSE` 和版权声明完整保留。

## 这版增加了什么

- 使用浏览器标准 **Media Session API** 向车机、手机和桌面系统报告当前歌曲、歌手和专辑。
- 不向系统媒体卡片额外请求封面：背景封面已经占满慢速连接；再取一张 512px 封面会与音频流竞争，增加切歌等待。
- 注册系统媒体动作：播放、暂停、停止、上一首、下一首、向前/向后跳转和定位播放位置。
- 车机或耳机发来的硬件媒体按键直接调用原播放器的 `P.play()`、`P.pause()`、`prev()`、`next()`，
  没有新建第二个播放器，也没有改变原有曲库、歌词、收藏、音质切换或播放统计逻辑。
- 同步 `playing/paused` 状态以及时长、播放速率和当前位置；系统媒体卡片可以显示更准确的进度。
- 自然播完后，如果浏览器又自动发送一次 `nexttrack`，会去重，避免连续跳过两首歌。
- 重置连接信息时清除系统媒体卡片里的旧歌曲和旧进度。
- Media Session 不可用、某个动作不受支持或封面地址不可用时，相关功能静默跳过，不影响原有播放。

实现集中在：

- `tools/media-session.js`：独立、可测试的 Media Session 适配层。
- `tools/sync-media-session.cjs`：把适配层内联进单文件 `index.html`。
- `tests/media-session.test.cjs` 和 `tests/playback.test.cjs`：媒体按键、状态、进度及现有播放回归测试。

## 验证

```sh
node --test tests/*.test.cjs
```

当前完整测试结果：**78 项通过，0 项失败**。测试使用模拟的 Media Session 和音频对象，不需要在车上运行，
也不会请求任何私人播放服务。

修改共享实现后，运行下面的命令重新生成内联代码：

```sh
node tools/sync-media-session.cjs
```

`index.html` 仍然是可单独部署的唯一页面，没有增加构建步骤、外部脚本或新的后端。

## 部署到自己的 GitHub Pages

1. 在 GitHub 创建空仓库，不要在网页上额外初始化 README。
2. 在本目录把 `origin` 改为上游、把自己的仓库添加为新的 `origin`：

   ```sh
   git remote rename origin upstream
   git remote add origin https://github.com/<你的GitHub用户名>/<仓库名>.git
   git push -u origin main
   ```

3. 在仓库的 **Settings → Pages** 中选择从 `main` 分支根目录发布。
4. 打开 `https://<你的GitHub用户名>.github.io/<仓库名>/`。

GitHub Pages 使用 HTTPS，所以设置里的 Navidrome 地址也必须能从浏览器通过 HTTPS 访问。新页面属于新的来源，
原上游演示站里保存的地址和账号不会自动迁移；请在自己的页面设置中重新填写。账号密码只保存在浏览器
`localStorage`，不要写入 `index.html`、提交记录或截图。

## 特斯拉车机上的预期与边界

- **拨轮/方向盘切歌：**这一版已经准备好标准媒体按键接口，但最终是否生效取决于特斯拉浏览器是否把拨轮动作
  转发为系统 `previoustrack`、`nexttrack` 等媒体动作。这个代码本身无法直接读取方向盘或 CAN 总线。
- **后台播放：**代码原本就不会因为页面隐藏而主动暂停，这版也没有增加主动暂停。若切换到其他车机应用后声音
  仍被特斯拉浏览器挂起，那是浏览器生命周期限制，Media Session 不能保证绕过。
- **建议实测：**用自己的 Pages 地址连接 Navidrome、播放一首歌，再分别测试方向盘下一首/上一首、系统媒体卡片
  的播放暂停，以及切换到地图或其他应用后的音频状态。

## 许可证

上游及本修改版均按 MIT 许可证提供，不附带担保。本修改版不是 Navidrome 或特斯拉官方产品。

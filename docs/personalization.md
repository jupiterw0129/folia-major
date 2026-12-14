# JupiterW 音乐站个性化契约与升级清单

适用：`music.jupiterw.com`，基于 Folia 的个人部署。
这份文件记录**源码中的定制行为**，不是浏览器配置备份。禁止把口令、Cookie、插件密钥写入文档或补丁。

## 必须保留的行为

| 项目 | 当前约定 | 主要代码与验证位置 |
| --- | --- | --- |
| 主页入口 | `?from=leleo-home` 才显示房子；点击沿用浏览器返回；房子在钥匙上方，右侧贴边留 16px；播放页随原有 chrome 隐藏且不能聚焦 | `src/components/ReturnHomeButton.tsx`、`src/App.tsx`、`useAppChromeStore` |
| 私人音源入口 | 钥匙图标，无常驻文字；与房子同列、同显隐规则；保留连接/主动断开面板 | `src/components/app/private-source/PrivateSourceControl.tsx` |
| 触屏灯泡 | 提示功能保留；个人部署或主页入口模式下向左让位，不能挤走房子/钥匙；隐藏后的触摸唤起热区必须同步移动，不能点击钥匙却唤起提示 | `src/components/ponder/PagePonderTouchButton.tsx` |
| 平台登录与音源独立 | 不登录 QQ/网易也可选择公开曲库、探索、搜索；平台登录只用于其账户能力，**不决定在线播放来源** | `privateSourceProviders.ts`、`searchSources.ts`、`library/core/home/homeSources.ts`、各 provider 的匿名浏览能力 |
| 在线播放只走私人源 | `VITE_CERU_ONLY=true` 或个人域名强制启用；播放经 Omni → Ceru；失败绝不回退平台 URL、试听或旧预取媒体地址；本地/Navidrome 不受影响 | `services/onlineMusic/omni.ts`、`ceru/ceruClient.ts`、播放启动/恢复/transport、`prefetchService.ts` |
| 音源授权 | 必须先输入个人访问口令；180 天 Secure/HttpOnly/SameSite 签名 Cookie，临近到期续期；主动断开清除授权；锁排序避免续期覆盖退出 | `worker/ceru.ts`、`ceruClient.ts`、`test/unit/ceru/`；详见 [私人音源说明](private-ceru-source.md) |
| 音质 | 首次私人源默认母带；保留已选音质；缺档时按母带 → Hi-Res → 无损 → 高 → 标准降级；鉴权、限流、故障不当作缺档重试 | `useAudioSettingsStore.ts`、`worker/ceru.ts`、`test/unit/settings/audioQualityMigration.test.ts` |
| 当前音质标识 | 展开和紧凑控制条都显示当前来源报告的音质；不能把请求“母带”伪装成实际“母带”；保留音质选择与三份基础语言映射 | `floating-player/AudioQualityBadge.tsx`、`CompactCapsuleContent.tsx`、`FloatingPlayerControls.tsx`、`i18n/audioQuality.ts` |
| 曲库 API | 构建时 QQ `/api/qq`、网易 `/api/netease`（允许显式外部网易配置）；内置网易只提供公开元数据，不提供平台音频 | `deploy-cloudflare.ps1`、`worker/index.ts`、`worker/netease/`、各 provider |
| 用户本地设置 | 已发布存储键不可改名；保留升级前设置快照和旧播放布局标记；不重置主题、歌词、布局、账号或播放偏好 | `services/settingsSafetyMigration.ts`、`stores/storagePrimitives.ts`、已有迁移测试 |

## 每次跟随上游升级

1. **先归档再升级**：记录 `git status`、基点 commit 和线上版本 ID；保存跟踪文件 diff（含二进制）、未跟踪源码/测试/文档清单。`git diff` 不含新文件，不能单独当完整备份。不要复制 `.env`、`.wrangler`、口令或会话。
2. 导出应用外观配置，保留部署回滚点。不清站点数据、不重命名存储键、不自动替换个人配置。
3. 在独立分支合并上游，逐项检查上表；避免整目录覆盖。处理接口变化时保留 Omni 路由边界，不把个人旁路加进平台账户逻辑。
4. 运行 `node dev/checkPersonalization.mjs` 和对应测试、类型检查。这个静态检查只是防止接入点被删除，**不能证明行为完全正确**；检查失败需核对，不可直接删规则。
5. 真浏览器核对：手机竖屏/横屏和电脑；灯泡显示/隐藏/再次唤起；房子上、钥匙下且无重叠；播放器 chrome 隐藏后两个按钮不可点。
6. 不登录平台，只授权私人源：切换 QQ/网易，探索/搜索/播放；检查真实报告音质和缺档降级。断开后不得继续请求新在线音频；本地曲目仍可播放。不要用空口令或跳过验证测试成功路径。
7. 相关单测：`npm run test:unit -- test/unit/ceru test/unit/settings/audioQualityMigration.test.ts test/unit/search/searchSources.test.ts test/unit/library/core/homeSources.test.ts test/unit/onlineMusic/omniAudioFailure.test.ts`。新行为按仓库 workflow 审查。
8. 用 `npm run deploy:cloudflare` 发布，不能漏掉构建期 API 配置或 `VITE_CERU_ONLY`。核验线上资源与授权边界，再记录版本与回滚 ID。

## Web 音源升级

网易云网页适配保留自上游删除前的 `136fd48c9^`，放在 `webSources/netease/`，不加入桌面端。由 `dev/sources/webSourcePlugin.mjs` 在个人部署设置网易 API 后注册。内置公开曲库不需要平台注册或会话；母带由 Ceru 解析，不向 Folium 平台请求。

## 工作树提示

文档不会替代 Git 备份；更新前应把已有定制和未跟踪源码、测试纳入可恢复版本。未经用户要求不自动提交或推送。

## 本次修复与归档（2026-11-23）

- Worker 发布版本：`73767dae-631a-447b-a560-bf912ca042fe`，前一版本 `947b9181-2806-48d0-8bef-03e751fe76e8` 可回滚。
- `../tmp/mobile-fixes/music-personalization-tracked.patch` 加 `music-personalization-new-files.zip` 保存当前定制；基点与新文件清单在同目录 snapshot JSON。不要只恢复其中一份。
- 类型检查、Dedicatus、81 项相关单测通过；触屏布局、灯泡热区、chrome 隐藏及手机星辰请求经浏览器模拟核对。独立第二轮未发现中高问题。
- 全量 lint 仍有本次之前工作树中的错误，主要在网易 provider、Omni 和 foliumDto 测试；未混入修改，也未宣称全量 lint 通过。

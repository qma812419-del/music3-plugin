# 网易云 + QQ + 酷狗 · 松果 SONG 音源插件

给 [松果 SONG](https://github.com/egoist/mygo-music)（MyGo Music 内核）用的第三方音源插件：
三个音源合并搜索，点开即播，不下载、不占存储。

- **网易云**：官方公开接口，320K MP3，歌词带翻译
- **QQ 音乐**：官方 vkey 直链（免费曲目 m4a），歌词
- **酷狗**：tracker 签名直链（mp3），歌词

会员 / 独家曲目拿不到完整音频，属版权限制，不是插件故障。

## 安装

### 方式一：ZIP（最简单）

1. 下载 Releases 里的 `music3-x.y.z.zip`
2. 松果 SONG → 设置 → 插件管理 → 导入 ZIP → 选这个文件
3. 回到底栏「音源」→ 选「网易云 + QQ + 酷狗」

### 方式二：从 GitHub 安装（能跟随更新）

松果 SONG → 设置 → 插件管理 → 从 GitHub 安装 → 填本仓库地址：

```
https://github.com/qma812419-del/music3-plugin
```

以后仓库打新 tag，插件列表里可以更新，不用再手动传 ZIP。

## 分享给朋友

- **只分享 ZIP**：把 Releases 里的 zip 发给对方（微信/QQ 都行），对方按「方式一」导入即可。
  注意聊天软件可能把 `.zip` 拦下来，改成 `music3-x.y.z.zip` 直接发文件，或走网盘。
- **分享仓库地址**：对方装松果后，「从 GitHub 安装」填上面的地址，以后还能跟着更新。

朋友不需要懂代码，也不需要注册任何账号——插件本身不登录、不填 Cookie。

## 插件做了什么

| 能力 | 实现 |
| --- | --- |
| `search` | 三源并发搜索，同名同歌手去重（网易云 > QQ > 酷狗） |
| `home` / `browse` | 网易云热歌 / 飙升 / 新歌 / 原创榜 |
| `stream` | 现签直链：网易云 320K、QQ vkey、酷狗 md5 签名 tracker |
| `lyrics` | 三源歌词，网易云附翻译 |
| `like` / `liked` / `played` / `recent` | 存在宿主本地，随插件 id 保留 |

出错分三类，宿主会按 `code` 处理：

- `unavailable`：这首没有可用音频（会员/版权/接口临时故障）
- 其它错误：直接展示 message

## 更新（接口变了要改代码）

平台改接口、加签名或封第三方时，插件会返回「要会员 / 暂时没有音源」，这时需要：

1. 改 `index.js` 里对应的函数（`wySearch` / `qqSearch` / `kgStream` …）
2. 本地自测：
   ```bash
   node --input-type=module -e "globalThis.host={t:s=>s,storage:{get:()=>null,set:()=>{}},setting:{get:()=>undefined}};import('./index.js').then(async m=>{const r=await m.search({query:'理想三旬'});console.log(r.tracks.length);})"
   ```
3. 改 `plugin.json` 的 `version`，提交，打 tag：
   ```bash
   git tag v1.1.1 && git push origin v1.1.1
   ```
   GitHub Actions 会自动打包并发布 zip 到 Releases。

## 已知限制

- **汽水音乐**：接口要 App 级签名头（X-Helios / X-Medusa），音频本身加密，插件环境解不开，未收录。
- **QQ 搜索**：官方搜索对未登录请求返回空，借用公开接口 `api.vkeys.cn` 取 songmid；该接口失效时只影响 QQ 结果。
- 付费曲目一律不下发地址，不做任何绕付费/DRM 逻辑。

## 免责声明

本项目与网易云音乐、QQ 音乐、酷狗音乐无隶属关系，仅解析各自公开接口用于个人学习与自用；
音频版权归各平台与原作者所有，请勿用于传播或商业用途。

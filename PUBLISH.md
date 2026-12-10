# 发布与切换手册

本文件记录 Remote Deck 从仓库到用户桌面的完整步骤。**切换桌面 profile 前请先读完第 5 节。**

## 0. 当前状态

- 当前代码版本：见 `package.json` 的 `version`
- 仓库：`https://github.com/zetxtech/dsh-remote-deck`（`origin`，CI 与 tag 都在这里）
- npm：`dsh-remote-deck` 已发布（首个公开版本 `1.46.0`），**之后的版本由 GitHub Actions 通过可信发布（OIDC）自动发出**，不需要本地 token
- 测试 profile：`deckcheck`（不影响桌面）

## 1. 发布一个版本

唯一需要的动作是**推一个 tag**：

```sh
npm run check && npm test        # 本地先过一遍
# 更新 package.json 的 version 与 CHANGELOG.md 的对应段落
git add -A && git commit -m "release: 1.48.0"
git tag -a v1.48.0 -m "DSH Remote Deck 1.48.0"
git push origin main && git push origin v1.48.0
```

`.github/workflows/release.yml` 随后会：校验 → 测试 → 打包 → 建 GitHub Release（附
`dsh-remote-deck-*.tgz`）→ **用可信发布发到 npm 并附 provenance**。

> 推 tag 时用哪把 SSH key：本机 `~/.ssh/config` 把 `github.com` 指向 `ssh.github.com:443`
> 走本地代理；若 `git push` 报 `Permission denied (publickey)`，说明当前 agent 里放的是
> 别的 key —— 换一把 GitHub 认的即可（`ssh-add -l` 找注释为账号名的那个）。

## 2. 可信发布（Trusted Publishing）

npm 后台 → 包的 **Trusted Publisher** 表单，必须与本仓库、本工作流完全一致（**创建后不可修改**）：

| 字段 | 值 |
| --- | --- |
| Publisher | GitHub Actions |
| Organization or user | `zetxtech` |
| Repository | `dsh-remote-deck` |
| Workflow filename | `release.yml` |
| Environment name | 留空 |
| Allowed actions | 勾 **Allow npm publish** |

工作流里对应的是 `permissions: id-token: write` 与 `npm publish --access public --provenance`；
**不存任何 NPM_TOKEN**。`npm stage publish` 始终允许，但我们不走暂存流程。

## 3. 需要手动发布时（应急）

工作流坏掉、或要发一个未被 CI 覆盖的版本时才用：

```sh
npm whoami                                   # 确认登录；401 说明 token 过期
npm pack                                     # 生成 dsh-remote-deck-<version>.tgz
npm publish ./dsh-remote-deck-<version>.tgz --access public
```

两个踩过的坑：

- **`npm login` 报 `EPERM ... C:\Users\Jack\.npmrc`**：不是 npm 的问题，是当前 shell 处于沙箱
  （该路径的 ACL 只给沙箱组读权限）。把配置指到 TEMP 即可：
  `$env:NPM_CONFIG_USERCONFIG="$env:TEMP\npmrc-publish"`（缓存同理 `NPM_CONFIG_CACHE`）。
- **`npm@latest` 装不上**：npm 12 要求 Node ≥ 22.22；Node 22.14 用 `npx --yes npm@11`。

手动发布的版本没有 provenance；CI 发的有。

## 4. DSH 插件市场

市场索引由 DSH 侧维护。准备一段 100 字以内的简介 + 仓库地址 + 截图，按市场要求提交；
在此之前，用户可以直接用仓库地址安装：

```sh
dsh plugin add git+https://github.com/zetxtech/dsh-remote-deck.git
```

## 5. 桌面 profile 切换（需用户确认后执行）

**风险说明**：两个插件都会接管 `ctx.fs`，同一个 profile 不能同时启用。切换后需要重启 DSH；
旧插件文件与 `package.json` 备份都会保留，可一键回滚。

```powershell
# 1) 备份现状（install.ps1 另外会保存 package.json.bak-before-deck）
$prof = "$env:DSH_HOME\profiles\desktop"
Copy-Item "$prof\package.json" "$prof\package.json.bak-remote-deck" -Force

# 2) 一条命令切换：安装 Remote Deck 并从该 profile 移除旧插件登记（旧文件保留）
cd <repo>
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Profile desktop -RemoveOld

# 3) 完全退出 DSH 再打开（托盘退出，确认进程结束）
```

切换后验证：

1. 侧栏出现 **SSH** 胶囊，可通过快速面板打开远程控制台；
2. 旧连接仍在，原工作区仍在侧栏；
3. 在远程工作区新建会话，`bash` 执行 `pwd` 为远端路径；
4. 终端能打开、端口页能发现监听端口；
5. 面板底部版本与 `package.json` 一致。

回滚：

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1 -Rollback -Profile desktop
# 再重新确认 dsh-remote-ssh 在 bundles 中，重启 DSH
```

## 6. 凭证与安全

- 推送使用已配置的 SSH key（`ssh -T git@github.com` 验证），不要用账号密码。
- token 只在当次命令中使用，不写进任何文件、不提交、不留在 shell 历史里。
- 推送完成或失败后，可在 GitHub 设置里立即撤销该 token。
- 不要在本仓库提交 `connections.json`、`secrets.json`、会话记录或任何私钥。

## 7. 发布后回归清单

- [ ] `npm run check` / `npm test` / `npm run pack:dry` 通过
- [ ] 干净 profile 安装：`dsh plugin add dsh-remote-deck` 后可用
- [ ] 迁移：旧连接/工作区/会话可见
- [ ] 远端执行：`bash`、读写、`grep`/`glob` 正确
- [ ] 终端：输入命令有输出
- [ ] 端口：发现 + 转发 + 停止
- [ ] 深色/浅色截图与 README 一致
- [ ] 回滚脚本实测可用

## 8. 插件市场（dsh.so）

- 提交入口：<https://www.dsh.so/submit>（粘贴仓库 URL，无需 GitHub 授权，服务端自动扫描）
- 2026-11-05 已提交：issue `#430`（提交响应返回；仓库 `ihuajiu/dsh-plugin-submissions`）
- 收录流程：格式校验 → 安全扫描 → 维护者合并 → 出现在 `cdn.dsh.so/market/index.json`
- 仓库有更新后，用同一入口重新提交一次（服务端会重新扫描最新 release）
- 收录后市场里会显示安装方式；国内网络也可用仓库 README 里的代理命令

## 9. 后续更新与同步

发布新版本：

```powershell
# 1) 改 package.json version 与 index.js BUILD（必须一致）
# 2) 更新 CHANGELOG
.\scripts\release.ps1 -Tag
git push origin main
git push origin v<version>
```

- GitHub Actions 自动跑 check/test 并创建 Release、附 `dsh-remote-deck-<version>.tgz`
- 本机更新：`git pull` 后 `powershell -ExecutionPolicy Bypass -File .\install.ps1 -Profile desktop`，完全退出 DSH 再打开
- 市场更新：重新走一遍第 8 节的提交入口

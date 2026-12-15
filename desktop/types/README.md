# Electron 类型声明（vendored）

`electron.d.ts` 来自本机全局 Electron **45.4.1**：

```
C:\Users\15572\AppData\Roaming\npm\node_modules\electron\electron.d.ts
```

用途：`tsconfig.main.json` 的 `checkJs` 需要 `import ... from 'electron'` 的类型；项目按全局工具链约束不安装本地 Electron 二进制，因此只把类型声明入库。

更新方式（升级全局 Electron 后）：

```powershell
Copy-Item "$env:APPDATA\npm\node_modules\electron\electron.d.ts" desktop/types/electron.d.ts -Force
```

- 这是 MIT 许可的 Electron 官方类型声明，版权归 Electron 团队。
- 打包仍使用全局 `electronDist`（见 `electron-builder.yml`），本目录不参与构建产物。

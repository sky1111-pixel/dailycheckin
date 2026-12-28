# 便携 3D 查看器

独立的 Windows 桌面模型查看器。使用 Electron 内置 Chromium 和 Three.js 渲染，模型在本机读取，不需要联网，也不会上传文件。

## 支持格式

GLB、glTF、OBJ、STL、PLY、FBX。打开含外部贴图或 `.bin` 资源的 glTF 时，请选择模型所在文件夹，查看器会从所选文件中解析关联资源。

## 开发

需要 Node.js 22 或更高版本：

```sh
npm install
npm run dev
```

## 构建 Windows 便携版

```sh
npm run dist:win
```

生成的单文件免安装程序位于 `release/`。也可以构建一个可拷贝的便携文件夹（内含 exe 和运行时）：

```sh
npm run dist:win:folder
```

文件夹版本输出到 `release/win-unpacked/`。单文件 exe 构建建议在 Windows 环境执行；macOS/Linux 的交叉打包受本机打包工具链限制。

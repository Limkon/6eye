// 默认导出空 Map，使 Node.js 原生 ESM 直接加载 src/index.js 时无需任何自定义 loader。
// 执行 `npm run build` 时，build.js 会将此模块替换为内联的 FontAwesome 与 Marked 资源。
export default new Map();

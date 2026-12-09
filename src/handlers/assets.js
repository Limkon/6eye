// 在 esbuild 构建（Cloudflare Worker 单文件打包）时，此模块会被 build.js 的插件自动替换为内联静态资源字典；
// 在普通 Node.js 直接运行源码时，此模块为空 Map，由 server.js 注入基于本地磁盘的 env.ASSETS 提供服务。
import bundledVendorAssets from './vendor-bundle.js';

export function handleAssetRequest(path, request, env) {
    const asset = bundledVendorAssets.get(path);
    if (asset) {
        return new Response(asset.body, {
            status: 200,
            headers: {
                'Content-Type': asset.contentType,
                'Cache-Control': 'public, max-age=86400, immutable',
                'X-Content-Type-Options': 'nosniff'
            }
        });
    }
    if (env && env.ASSETS && typeof env.ASSETS.fetch === 'function') {
        return env.ASSETS.fetch(request);
    }
    return new Response('Not Found', { status: 404 });
}

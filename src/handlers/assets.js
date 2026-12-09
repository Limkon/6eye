import allMinCss from '../vendor/fontawesome/css/all.min.css';
import faSolidWoff2 from '../vendor/fontawesome/webfonts/fa-solid-900.woff2';
import faRegularWoff2 from '../vendor/fontawesome/webfonts/fa-regular-400.woff2';
import faBrandsWoff2 from '../vendor/fontawesome/webfonts/fa-brands-400.woff2';
import faV4CompatWoff2 from '../vendor/fontawesome/webfonts/fa-v4compatibility.woff2';
import markedMinJs from '../vendor/marked/marked.min.js';

const VENDOR_ASSETS = new Map([
    ['/src/vendor/fontawesome/css/all.min.css', { body: allMinCss, contentType: 'text/css; charset=utf-8' }],
    ['/src/vendor/fontawesome/webfonts/fa-solid-900.woff2', { body: faSolidWoff2, contentType: 'font/woff2' }],
    ['/src/vendor/fontawesome/webfonts/fa-regular-400.woff2', { body: faRegularWoff2, contentType: 'font/woff2' }],
    ['/src/vendor/fontawesome/webfonts/fa-brands-400.woff2', { body: faBrandsWoff2, contentType: 'font/woff2' }],
    ['/src/vendor/fontawesome/webfonts/fa-v4compatibility.woff2', { body: faV4CompatWoff2, contentType: 'font/woff2' }],
    ['/src/vendor/marked/marked.min.js', { body: markedMinJs, contentType: 'application/javascript; charset=utf-8' }]
]);

export function handleAssetRequest(path, request, env) {
    const asset = VENDOR_ASSETS.get(path);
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

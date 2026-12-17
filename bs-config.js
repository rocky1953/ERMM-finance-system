/**
 * BrowserSync 前端开发配置
 * 代理 Express（3008），监听 public 下的前端文件并自动刷新浏览器。
 */
module.exports = {
    proxy: 'http://localhost:3008',
    port: 3000,
    files: [
        'public/**/*.html',
        'public/**/*.css',
        'public/**/*.js'
    ],
    watchOptions: {
        ignoreInitial: true,
        awaitWriteFinish: {
            stabilityThreshold: 200,
            pollInterval: 100
        }
    },
    open: false,
    notify: false,
    ui: false,
    ghostMode: false,
    injectChanges: true,
    reloadDebounce: 500,
    reloadDelay: 200
};

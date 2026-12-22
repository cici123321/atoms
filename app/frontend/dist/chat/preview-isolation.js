// 只用于让已注册旧脚本的浏览器退出隔离，不再拦截请求。
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.registration.unregister()));

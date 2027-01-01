const http = require('http');
const fs = require('fs');
const path = require('path');

const apkPath = path.join(__dirname, '..', 'VidTube-release.apk');
const PORT = 8090;

const server = http.createServer((req, res) => {
  if (req.url !== '/' && req.url !== '/VidTube-release.apk') {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
    return;
  }
  const stat = fs.statSync(apkPath);
  res.writeHead(200, {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Length': stat.size,
    'Content-Disposition': 'attachment; filename="VidTube-release.apk"',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(apkPath).pipe(res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`VidTube APK download server listening on http://0.0.0.0:${PORT}/VidTube-release.apk`);
});

'use strict';
// Emülatörde: sunucu kapalı uyarısı, sitenin açılması, ilk APK'dan güncelleme, yeni APK'da bildirimden güncelleme.
// Kullanım: node android/deneme.cjs ilk.apk yeni.apk sonraki.apk
const { execFileSync, fork } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');

const types = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.html': 'text/html', '.json': 'application/json', '.apk': 'application/vnd.android.package-archive' };
if (process.argv[2] === 'sunucu') { // ayrı işlemde çalışır, adb beklerken tıkanmaz
  http.createServer((req, res) => {
    const url = path.posix.normalize(new URL(req.url, 'http://x').pathname);
    let file = path.join(url.startsWith('/app/') ? 'yayin' : 'dist', url);
    if (url.endsWith('.apk')) fs.appendFileSync('yayin/indirmeler.txt', (req.headers['user-agent'] || '-') + '\n');
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (/^\/(app|api)\//.test(url)) return res.writeHead(404).end();
      file = 'dist/index.html';
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  }).listen(4200, '0.0.0.0', () => process.send('hazır'));
  return;
}

const PKG = 'com.sssalih.movieapp';
const [first, current, next] = process.argv.slice(2);
const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
const sh = (command) => adb('shell', command);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const open = () => sh(`am start -W -n ${PKG}/.MainActivity`);
const version = () => Number((sh('dumpsys package ' + PKG).match(/versionCode=(\d+)/) || [])[1]);
fs.mkdirSync('ekranlar', { recursive: true });
const shot = (name) => fs.writeFileSync(`ekranlar/${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 28 }));

async function waitFor(what, seconds, check) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    try {
      const result = await check();
      if (result) { console.log('OK', what); return result; }
    } catch { /* ekran henüz hazır değil */ }
    await sleep(800);
  }
  throw new Error('Görünmedi: ' + what);
}

function find(pattern) {
  sh('uiautomator dump /sdcard/ui.xml');
  for (const node of sh('cat /sdcard/ui.xml').match(/<node [^>]*>/g) || []) {
    const words = [/ text="([^"]*)"/, / content-desc="([^"]*)"/].map((r) => (node.match(r) || [])[1] || '');
    const b = (node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/) || []).slice(1).map(Number);
    if (words.some((w) => pattern.test(w)) && b[2] > b[0] && b[3] > b[1]) return [(b[0] + b[2]) >> 1, (b[1] + b[3]) >> 1];
  }
  return null;
}
async function tap(what, pattern) {
  const at = await waitFor(what, 60, () => find(pattern));
  sh('input tap ' + at.join(' '));
}

const publish = (code, apk) => {
  fs.copyFileSync(apk, 'yayin/app/MovieApp.apk');
  fs.writeFileSync('yayin/app/latest.json', JSON.stringify({ code, name: `${code}.0`, notes: 'Deneme.' }));
};
const downloads = () => (fs.existsSync('yayin/indirmeler.txt') ? fs.readFileSync('yayin/indirmeler.txt', 'utf8').trim().split('\n') : []);
async function leave() { // uygulama tamamen arka plana geçene kadar bekler
  sh('input keyevent KEYCODE_HOME');
  await waitFor('arka plana geçti', 40, () => new RegExp('ActivityRecord\\{[^\\n]*' + PKG + '[\\s\\S]*?state=(\\w+)').exec(sh('dumpsys activity activities'))?.[1] === 'STOPPED');
  await sleep(500);
}

async function main() {
  sh('settings put global hide_error_dialogs 1');
  // Chrome'un ilk açılış ekranları atlanır
  sh(`echo "chrome --disable-fre --no-first-run --no-default-browser-check" > /data/local/tmp/chrome-command-line`);
  sh('am set-debug-app --persistent com.android.chrome');
  adb('install', '-r', first);
  open();
  await waitFor('sunucu kapalı uyarısı', 60, () => find(/Sunucuya ulaşılamadı/));
  shot('1-kapali');

  fs.mkdirSync('yayin/app', { recursive: true });
  const server = fork(__filename, ['sunucu']);
  process.on('exit', () => server.kill());
  await new Promise((r) => server.once('message', r));
  await leave();
  open();
  await waitFor('site açıldı', 60, () => find(/Hesap oluştur/));

  // İlk APK: düğme APK'yı tarayıcıda açar
  publish(50, current);
  await leave();
  adb('logcat', '-c');
  open();
  await waitFor('ilk APK güncellemeyi gösteriyor', 60, () => find(/Yeni sürüm hazır: 50\.0/));
  shot('2-ilk-apk');
  await tap('ilk APK Güncelle düğmesi', /^Güncelle$/);
  await waitFor('tarayıcı açıldı', 30, () => /START u0 .*act=android\.intent\.action\.VIEW dat=http/.test(adb('logcat', '-d')));
  await waitFor('tarayıcı APK istedi', 40, () => downloads().some((ua) => ua.includes('Chrome') && !ua.includes('; wv')));
  await sleep(3000);
  shot('3-tarayici');

  // Yeni APK, ilkinin üstüne kurulur
  adb('install', '-r', current);
  if (version() !== 50) throw new Error('üstüne kurulmadı');
  open();
  await tap('bildirim izni', /^Allow$/);
  await waitFor('site yeni APK ile açıldı', 60, () => find(/Hesap oluştur/));
  await sleep(3000);
  if (find(/Yeni sürüm hazır/)) throw new Error('güncel sürümde güncelleme gösteriyor');

  // Güncel sürümde bildirim çıkmaz
  const notified = () => new RegExp('NotificationRecord\\([^\\n]*pkg=' + PKG).test(sh('dumpsys notification --noredact'));
  const runCheck = () => sh(`cmd jobscheduler run -f ${PKG} 1`);
  await leave();
  runCheck();
  await sleep(4000);
  if (notified()) throw new Error('güncel sürümde bildirim gösteriyor');

  // Sitedeki düğme güncellemeyi başlatır; izin verilmeden dönülür
  publish(99, next);
  open();
  await tap('yeni APK Güncelle düğmesi', /^Güncelle$/);
  await waitFor('düğme izin ekranını açtı', 60, () => find(/^Allow from this source$/));
  sh('input keyevent KEYCODE_BACK');
  await sleep(1000);
  await leave();

  // Uygulama arka plandayken bildirim gelir, basılınca indirip kurar
  runCheck();
  await waitFor('güncelleme bildirimi geldi', 30, notified);
  sh('cmd statusbar expand-notifications');
  await sleep(1500);
  shot('4-bildirim');
  await tap('güncelleme bildirimi', /Yeni sürüm hazır: 99\.0/);
  await tap('izin ekranı', /^Allow from this source$/);
  await sleep(1500);
  shot('5-izin');
  sh('input keyevent KEYCODE_BACK');
  let asked = false;
  await waitFor('yeni sürüm kuruldu', 90, () => {
    if (version() === 99) return true;
    const at = find(/^(update|install|güncelle|yükle)$/i);
    if (at && !/com\.sssalih\.movieapp\/\.MainActivity/.test(sh('dumpsys activity activities | grep -i resumed'))) {
      if (!asked) shot('6-onay');
      asked = true;
      sh('input tap ' + at.join(' '));
    }
    return false;
  });
  console.log('Android onay sordu mu:', asked);
  await sleep(1000);
  shot('7-kuruldu');
  open();
  await waitFor('güncellemeden sonra site açılıyor', 60, () => find(/Hesap oluştur/));
  await sleep(3000);
  if (find(/Yeni sürüm hazır/)) throw new Error('güncelledikten sonra hâlâ soruyor');
  shot('8-sonra');
  if (/FATAL EXCEPTION[\s\S]{0,300}com\.sssalih\.movieapp/.test(adb('logcat', '-d'))) throw new Error('uygulama çöktü');
  console.log('OK hepsi');
}

main().then(() => process.exit(0), (e) => {
  console.error(e.message);
  try { shot('hata'); fs.writeFileSync('ekranlar/hata.xml', sh('cat /sdcard/ui.xml')); fs.writeFileSync('ekranlar/logcat.txt', adb('logcat', '-d', '-t', '3000')); } catch { /* emülatör yok */ }
  process.exit(1);
});

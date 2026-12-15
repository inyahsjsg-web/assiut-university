import puppeteer from 'puppeteer-core';
const url = process.argv[2]; const out = process.argv[3] || '/tmp/uni/shot.png';
const w = +(process.argv[4]||844), h = +(process.argv[5]||390);
const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars','--disable-dev-shm-usage']});
const page = await browser.newPage();
await page.setViewport({width:w,height:h,deviceScaleFactor:2,isMobile:true,hasTouch:true});
page.on('console', m => console.log('[console]', m.type(), m.text().slice(0,300)));
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,400)));
await page.goto(url, {waitUntil:'load', timeout:45000});
try { await page.waitForFunction('window.__ready===true', {timeout:20000}); } catch(e){ console.log('[warn] __ready timeout'); }
await new Promise(r=>setTimeout(r,1500));
const info = await page.evaluate(()=>({webgl: !!document.createElement('canvas').getContext('webgl2'), title: document.title}));
console.log('[info]', JSON.stringify(info));
await page.screenshot({path: out});
console.log('[shot]', out);
await browser.close();

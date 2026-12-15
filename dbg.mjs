import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({executablePath:'/usr/bin/google-chrome', headless:'new',
  args:['--no-sandbox','--enable-unsafe-swiftshader','--use-angle=swiftshader','--hide-scrollbars']});
const page = await browser.newPage();
await page.setViewport({width:844,height:390,deviceScaleFactor:2,isMobile:true,hasTouch:true});
page.on('pageerror', e=>console.log('[pageerror]', String(e).slice(0,300)));
await page.goto(process.argv[2], {waitUntil:'load'});
await new Promise(r=>setTimeout(r,4000));
console.log(JSON.stringify(await page.evaluate(()=>window.__dbg||null)));
await page.screenshot({path:'/tmp/uni/s5.png'});
await browser.close();

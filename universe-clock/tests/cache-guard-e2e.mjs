import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
let fail = 0;
const check = (name, cond, detail='') => { console.log(`${cond?'PASS':'FAIL'} ${name}${detail?' — '+detail:''}`); if(!cond) fail++; };

// 场景1：正常加载，自检不应误报，滑块真实拖动生效
{
  const ctx = await browser.newContext({ viewport:{width:1200,height:900} });
  const page = await ctx.newPage();
  const errors=[]; page.on('pageerror',e=>errors.push(String(e)));
  await page.goto('http://127.0.0.1:8080/',{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(3500);
  const loaded = await page.evaluate(()=>({
    ver: window.__UC_LOADED_VERSION,
    expect: window.__UC_EXPECT_VERSION,
    notice: getComputedStyle(document.getElementById('staleNotice')).display,
    dateLabel: document.getElementById('orbitDateLabel').textContent,
    earth: document.getElementById('earthGroup').getAttribute('transform'),
  }));
  console.log('=== 场景1 正常加载 ===', JSON.stringify(loaded));
  check('新脚本已加载并报告版本', loaded.ver==='2.0.2', loaded.ver);
  check('自检条不误报', loaded.notice==='none', loaded.notice);
  check('滑块日期已同步', /第\s*\d+\s*天/.test(loaded.dateLabel), loaded.dateLabel);

  await page.locator('#orbitYearRange').scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const box = await page.locator('#orbitYearRange').boundingBox();
  await page.mouse.move(box.x+box.width*0.2, box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+box.width*0.47, box.y+box.height/2, {steps:12});
  await page.mouse.up();
  await page.waitForTimeout(1000);
  const after = await page.evaluate(()=>({
    v:document.getElementById('orbitYearRange').value,
    date:document.getElementById('orbitDateLabel').textContent,
    earth:document.getElementById('earthGroup').getAttribute('transform'),
    lon:document.getElementById('earthHelioLon').textContent,
  }));
  console.log('=== 拖动后 ===', JSON.stringify(after));
  check('真实拖动改变日期', /6月/.test(after.date), after.date);
  const ey = parseFloat((after.earth.match(/translate\([\d.]+ ([\d.]+)\)/)||[])[1]);
  check('地球随之公转到下方', ey>180, after.earth);
  check('无 JS 错误', errors.length===0, String(errors.length));
  await ctx.close();
}

// 场景2：模拟旧缓存脚本（阻止加载版本标记）→ 自检条应出现
{
  const ctx = await browser.newContext({ viewport:{width:1200,height:900} });
  const page = await ctx.newPage();
  await page.addInitScript(()=>{ Object.defineProperty(window,'__UC_LOADED_VERSION',{value:undefined,writable:false,configurable:false}); });
  await page.goto('http://127.0.0.1:8080/',{waitUntil:'domcontentloaded'});
  await page.waitForTimeout(3200);
  const notice = await page.evaluate(()=>getComputedStyle(document.getElementById('staleNotice')).display);
  console.log('=== 场景2 旧脚本错配 ===', 'staleNotice display =', notice);
  check('错配时出现强制刷新提示', notice==='flex', notice);
  await ctx.close();
}

await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail?1:0);

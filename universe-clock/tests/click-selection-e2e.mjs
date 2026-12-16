import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
const page = await ctx.newPage();
const errors=[]; page.on('pageerror',e=>errors.push(String(e)));
await page.addInitScript(()=>{Object.defineProperty(window,'StelWebEngine',{configurable:true,set(fn){this.__real=fn;const w=o=>{const r=o.onReady;o.onReady=s=>{window.__stel=s;r&&r(s)};return this.__real(o)};Object.defineProperty(window,'StelWebEngine',{value:w,writable:true,configurable:true})},get(){return this.__real}})});
await page.goto('http://127.0.0.1:8080/',{waitUntil:'domcontentloaded'});
await page.waitForFunction(()=>!!window.__stel,{timeout:40000});
await page.waitForTimeout(2500);

let fail=0;
const check=(n,c,d='')=>{console.log(`${c?'PASS':'FAIL'} ${n}${d?' — '+d:''}`);if(!c)fail++;};
const detail = () => page.evaluate(()=>({
  status: document.getElementById('detailStatus').textContent,
  body: document.getElementById('detailBody').textContent,
  explain: document.getElementById('brightnessExplain').style.display,
  explainText: document.getElementById('brightnessExplain').textContent.slice(0,80),
  dropdown: document.getElementById('objectSelect').value,
}));

console.log('=== 初始（未选择）===');
let d = await detail(); console.log(JSON.stringify(d));
check('初始为未选择', d.status==='未选择', d.status);

console.log('\n=== 模拟画布点击命中 Deneb：直接写引擎 selection ===');
await page.evaluate(()=>{ window.__stel.core.selection = window.__stel.getObj('Deneb'); });
await page.waitForTimeout(700); // 等轮询(300ms)捕获
d = await detail(); console.log(JSON.stringify(d));
check('详情面板自动显示（无需下拉框）', d.status==='已读取真实字段', d.status);
check('显示天体名 Deneb', /Deneb/.test(d.body), d.body.slice(0,50));
check('显示真实视星等 1.25 等', /1\.25/.test(d.body), (d.body.match(/[\d.]+ 等/)||[])[0]);
check('亮度解释展开', d.explain==='block', d.explain);
check('下拉框同步到 Deneb', d.dropdown==='Deneb', d.dropdown);

console.log('\n=== 切换到另一颗星 Vega（模拟点击另一处）===');
await page.evaluate(()=>{ window.__stel.core.selection = window.__stel.getObj('Vega'); });
await page.waitForTimeout(700);
d = await detail(); console.log(JSON.stringify(d));
check('切换后天体名为 Vega', /Vega/.test(d.body), d.body.slice(0,40));
check('下拉框同步到 Vega', d.dropdown==='Vega', d.dropdown);

console.log('\n=== 点击空白：引擎清空 selection ===');
await page.evaluate(()=>{ window.__stel.core.selection = 0; });
await page.waitForTimeout(700);
d = await detail(); console.log(JSON.stringify(d));
check('清空后回到未选择', d.status==='未选择', d.status);
check('亮度解释收起', d.explain==='none', d.explain);

console.log('\n=== 下拉框路径仍正常 ===');
await page.selectOption('#objectSelect','Sirius');
await page.waitForTimeout(500);
d = await detail(); console.log(JSON.stringify(d));
check('下拉框选星仍显示详情', /Sirius/.test(d.body) && d.status==='已读取真实字段', d.status);

check('无 JS 错误', errors.length===0, String(errors.length));
await browser.close();
console.log(`\nDONE fail=${fail}`);
process.exit(fail?1:0);

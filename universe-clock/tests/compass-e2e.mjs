import { createRequire } from 'module';
const require = createRequire('/tmp/uc_playwright_tools/node_modules/');
const { chromium } = require('playwright');
const EXE='/tmp/uc_playwright_browsers/chromium-1259/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const b=await chromium.launch({headless:true,executablePath:EXE,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:1440,height:900}});
await p.addInitScript(()=>{Object.defineProperty(window,'StelWebEngine',{configurable:true,set(fn){this.__real=fn;const w=(o)=>{const r=o.onReady;o.onReady=(s)=>{window.__stel=s;r&&r(s);};return this.__real(o);};Object.defineProperty(window,'StelWebEngine',{value:w,writable:true,configurable:true});},get(){return this.__real;}});});
const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,120));});
await p.goto('http://127.0.0.1:8080/',{waitUntil:'domcontentloaded'});
await p.waitForFunction(()=>window.__stel,{timeout:35000}).catch(()=>{});
const eng=()=>p.evaluate(()=>{const c=window.__stel.core;return {yaw:+(c.observer.yaw*180/Math.PI).toFixed(1),pitch:+(c.observer.pitch*180/Math.PI).toFixed(1)};});
const txt=async id=>(await p.locator('#'+id).textContent().catch(()=>null))?.trim();

// 派发合成 orientation 事件（无 absolute 属性 → 相对模式）
async function orient(alpha,beta,gamma){
  // 模拟真实传感器高频连发（30 帧 ≈ 0.5 秒），让平滑收敛
  await p.evaluate(({alpha,beta,gamma})=>{
    for(let i=0;i<30;i++){
      window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{alpha,beta,gamma,absolute:false}));
    }
  },{alpha,beta,gamma});
  await p.waitForTimeout(200);
}

console.log('=== 1. 初始（未启用）===');
console.log('按钮:',await txt('compassBtn'),'| 状态:',await txt('compassStatus'),'| 引擎:',JSON.stringify(await eng()));

console.log('=== 2. 启用跟随 ===');
await p.click('#compassBtn');
await p.waitForTimeout(300);
console.log('按钮:',await txt('compassBtn'),'| 状态:',await txt('compassStatus'));

console.log('=== 3. 竖立指北 (α0 β90 γ0) → 方位≈0 仰角≈0 ===');
await orient(0,90,0);
console.log('引擎:',JSON.stringify(await eng()),'| 状态:',await txt('compassStatus'));

console.log('=== 4. 抬头看北方45° (α0 β135 γ0) → 仰角≈45 ★核心缺口 ===');
await orient(0,135,0);
console.log('引擎:',JSON.stringify(await eng()),'| 状态:',await txt('compassStatus'));

console.log('=== 5. 转向东 (α270 β90 γ0) → 方位≈90 仰角≈0 ===');
await orient(270,90,0);
console.log('引擎:',JSON.stringify(await eng()),'| 状态:',await txt('compassStatus'));

console.log('=== 6. 举过头顶 (α0 β180 γ0) → 仰角≈90 ===');
await orient(0,180,0);
console.log('引擎:',JSON.stringify(await eng()),'| 状态:',await txt('compassStatus'));

console.log('=== 7. 关闭跟随 → 按钮复位 ===');
await p.click('#compassBtn');
await p.waitForTimeout(200);
console.log('按钮:',await txt('compassBtn'),'| 状态:',await txt('compassStatus'));

console.log('JS错误数:',errs.length, errs.slice(0,3));
await b.close();

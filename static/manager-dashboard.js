/* Unified operation feedback: successful server-confirmed writes and native form redirects. */
function showActionFeedback(message,kind='success'){
 let box=document.getElementById('action-feedback');
 if(!box){box=document.createElement('div');box.id='action-feedback';box.setAttribute('role','status');box.setAttribute('aria-live','polite');box.style.cssText='position:fixed;z-index:99999;bottom:18px;left:18px;max-width:min(92vw,460px);padding:12px 18px;border-radius:10px;background:#176b45;color:#fff;box-shadow:0 4px 18px #0004;font: bold 13px Tahoma;';document.body.appendChild(box);}
 box.style.background=kind==='error'?'#a52b2b':'#176b45';box.textContent=message;box.hidden=false;clearTimeout(window.__actionFeedbackTimer);window.__actionFeedbackTimer=setTimeout(()=>{box.hidden=true;},5000);
}
(function(){
 const pending=sessionStorage.getItem('mine.pending-action');
 if(pending){sessionStorage.removeItem('mine.pending-action');showActionFeedback(pending+' با موفقیت انجام شد.');}
 document.addEventListener('submit',e=>{const f=e.target;if(f instanceof HTMLFormElement&&(f.method||'get').toLowerCase()==='post'){const label=f.querySelector('button[type="submit"],button:not([type])')?.textContent?.trim()||'ثبت اطلاعات';sessionStorage.setItem('mine.pending-action',label.replace(/[✔✓＋]/g,'').trim());}},true);
 const original=window.fetch.bind(window);
 window.fetch=async(...args)=>{const response=await original(...args);const init=args[1]||{};const method=String(init.method||'GET').toUpperCase();if(['POST','PUT','PATCH','DELETE'].includes(method)){if(response.ok){let msg='عملیات با موفقیت در سرور ذخیره شد.';try{const clone=response.clone(),type=clone.headers.get('content-type')||'';if(type.includes('json')){const data=await clone.json();if(data.message)msg=data.message;}}catch(_){}showActionFeedback(msg);}else{let msg='عملیات انجام نشد.';try{const clone=response.clone(),type=clone.headers.get('content-type')||'';if(type.includes('json')){const data=await clone.json();msg=data.detail||data.message||msg;}}catch(_){}showActionFeedback(msg,'error');}}return response;};
})();
function showAdminDialog(title,message,kind='success'){
 let modal=document.getElementById('manager-action-dialog');
 if(!modal){modal=document.createElement('div');modal.id='manager-action-dialog';modal.className='manager-action-overlay';modal.innerHTML='<section class="manager-action-box" role="dialog" aria-modal="true" aria-labelledby="manager-action-title"><h3 id="manager-action-title"></h3><p id="manager-action-message"></p><button type="button" class="manager-action-close">بستن و بازگشت</button></section>';document.body.appendChild(modal);modal.querySelector('button').addEventListener('click',()=>modal.hidden=true);modal.addEventListener('click',e=>{if(e.target===modal)modal.hidden=true;});document.addEventListener('keydown',e=>{if(e.key==='Escape')modal.hidden=true;});}
 modal.querySelector('h3').textContent=title;modal.querySelector('p').textContent=message;modal.querySelector('.manager-action-box').dataset.kind=kind;modal.hidden=false;modal.querySelector('button').focus();
}
(()=>{const $=s=>document.querySelector(s),fmt=n=>Number(n||0).toLocaleString('fa-IR',{maximumFractionDigits:2}),val=(n,u='')=>fmt(n)+(u?' '+u:'');
async function initMonth(){const el=$('#manager-month');if(!el)return;const names=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];let fallback=String(el.dataset.defaultMonth||'');let values=[];try{const r=await fetch('/api/available-months',{cache:'no-store'});if(!r.ok)throw new Error('months');const data=await r.json();fallback=String(data.current_month||fallback);values=Array.isArray(data.months)?data.months.map(String):[];}catch(e){}if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(fallback)){try{const r=await fetch('/api/clock',{cache:'no-store'});if(r.ok){const d=await r.json();fallback=String(d.jalali_date||d.date||'').slice(0,7);}}catch(e){}}if(/^\d{4}-(0[1-9]|1[0-2])$/.test(fallback))values.unshift(fallback);values=[...new Set(values.filter(v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(v)))].sort().reverse();if(!values.length)return;el.replaceChildren();values.forEach(value=>{const [y,m]=value.split('-').map(Number),o=document.createElement('option');o.value=value;o.textContent=names[m-1]+' '+y;el.appendChild(o);});el.value=fallback&&values.includes(fallback)?fallback:values[0];}
function draw(points){const c=$('#manager-chart');if(!c)return;const w=Math.max(280,c.clientWidth),h=160,dpr=window.devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;const x=c.getContext('2d');x.scale(dpr,dpr);x.clearRect(0,0,w,h);const L=38,R=8,T=12,B=22,pw=w-L-R,ph=h-T-B;const vals=points.flatMap(p=>[p.production,p.sales]).filter(v=>v!=null).map(Number),max=Math.max(1,...vals)*1.12;x.font='9px Tahoma';x.textAlign='right';x.fillStyle='#d0c8b7';for(let i=0;i<4;i++){let y=T+ph*i/3;x.strokeStyle='#ffffff25';x.beginPath();x.moveTo(L,y);x.lineTo(w-R,y);x.stroke();x.fillText(fmt(max*(1-i/3)),L-5,y+3)}[['production','#efa915'],['sales','#d85b48']].forEach(([k,color])=>{x.strokeStyle=color;x.lineWidth=2.4;x.beginPath();let started=false;points.forEach((p,i)=>{if(p[k]==null)return;const xx=L+(points.length<2?pw/2:pw*i/(points.length-1)),yy=T+ph-(Number(p[k]||0)/max)*ph;if(!started){x.moveTo(xx,yy);started=true}else x.lineTo(xx,yy)});x.stroke();points.forEach((p,i)=>{if(p[k]==null)return;const xx=L+(points.length<2?pw/2:pw*i/(points.length-1)),yy=T+ph-(Number(p[k]||0)/max)*ph;x.fillStyle=color;x.beginPath();x.arc(xx,yy,2.6,0,Math.PI*2);x.fill()})});x.textAlign='center';x.fillStyle='#d0c8b7';points.forEach((p,i)=>{if(points.length<=12||i%Math.ceil(points.length/8)===0)x.fillText((p.label||'').slice(-5),L+(points.length<2?pw/2:pw*i/(points.length-1)),h-5)});}
function renderManagerCards(d,h={}){
 const cards=[
  ['روزهای کاری',fmt(d.worked_days),'از '+fmt(d.days||0)+' روز ثبت‌شده','kpi-work','📅'],
  ['فروش',fmt(d.sales_tons)+' تن','فروش ثبت‌شده ماه','kpi-sales','🚚'],
  ['تولید سنگ‌شکن',fmt(d.production_tons)+' تن','تولید ثبت‌شده ماه','kpi-production','🏭'],
  ['گازوئیل مصرفی',fmt(d.diesel_tons)+' لیتر','مصرف ثبت‌شده ماه','kpi-diesel','⛽'],
  ['آب مصرفی',fmt(d.water_tons)+' لیتر','مصرف ثبت‌شده ماه','kpi-water','💧'],
  ['متراژ حفاری',fmt(d.drilling_meters)+' متر','حفاری ثبت‌شده ماه','kpi-drilling','⛏️'],
  ['دپوی موجود',fmt(d.stock_difference)+' تن','تولید منهای فروش','kpi-stock','🏔️'],
  ['تناژ تولیدی مصالح ماهانه',fmt(d.cadastral_material)+' تن','تولید مصالح ثبت‌شده در کاداستر این ماه','kpi-material','🪨'],
  ['مصرف برق ماهانه',fmt(d.electricity)+' کیلووات‌ساعت','ثبت ماهانه کنتور برق','kpi-electricity','⚡'],
  ['سرویس-تن',fmt(h.weight??d.haulage_weight)+' تن',fmt(h.services??d.haulage_services)+' سرویس · '+fmt(h.trucks??d.haulage_trucks)+' ماشین','kpi-haulage','🚛']
 ];
 $('#manager-kpis').innerHTML=cards.map(([label,value,note,cls,ico],i)=>'<article class="manager-kpi '+cls+'"><span class="kpi-icon">'+ico+'</span><span class="kpi-label">'+label+'</span><strong>'+value+'</strong><small>'+note+'</small>'+(i===0?'<div class="kpi-progress"><i style="width:'+Math.min(100,(d.days||0)?d.worked_days/d.days*100:0)+'%"></i></div>':'')+'</article>').join('');
}
async function load(){
 const month=$('#manager-month').value.trim();
 try{
  const r=await fetch('/api/summary?month='+encodeURIComponent(month),{cache:'no-store'});
  if(!r.ok)throw new Error('دریافت اطلاعات ناموفق بود ('+r.status+')');
  const d=await r.json(),days=d.daily||[],work=days.filter(x=>x.kind==='work'),noLoad=work.filter(x=>Number(x.incoming||0)===0),holidays=days.filter(x=>x.kind==='holiday');
  let haulage={};try{const hr=await fetch('/api/haulage/summary?month='+encodeURIComponent(month),{cache:'no-store'});if(hr.ok)haulage=await hr.json();}catch(_e){}
  renderManagerCards(d,haulage);
  $('#manager-production').textContent=fmt(d.production_tons);$('#manager-sales').textContent=fmt(d.sales_tons);$('#manager-difference').textContent=fmt(d.stock_difference);
  const ops=[['دپوی باطله',val(d.cadastral_waste,'تن')],['روزهای بدون بار',val(noLoad.length,'روز')],['روزهای تعطیل',val(holidays.length,'روز')],['آزمایش و آتشباری',val(d.events,'مورد')]];
  $('#manager-operations').innerHTML=ops.map(([a,b])=>'<div class="manager-operation"><span>'+a+'</span><b>'+b+'</b></div>').join('');
  const alerts=[],notices=[];
  const num=v=>Number(v)||0,avg=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:0;
  const sorted=[...days].sort((a,b)=>String(a.day).localeCompare(String(b.day)));
  const workSorted=sorted.filter(x=>x.kind==='work');
  noLoad.forEach(x=>alerts.push('توقف بارگیری: روز '+x.display_day+' روز کاری بوده اما بارگیری ثبت نشده است.'+(x.reason?' علت: '+x.reason:'')));
  if(!days.length)alerts.push('برای دوره انتخابی هیچ اطلاعات روزانه‌ای ثبت نشده است.');
  if(d.stock_difference<0)alerts.push('موجودی منفی: فروش از موجودی قابل محاسبه بیشتر شده و کسری '+fmt(Math.abs(d.stock_difference))+' تن است.');
  if(workSorted.length>=8){const x=workSorted[workSorted.length-1],base=workSorted.slice(-8,-1).map(z=>num(z.production)),b=avg(base),v=num(x.production);if(b>0&&v<b*.5)alerts.push('افت شدید تولید: تولید آخرین روز کاری بیش از ۵۰٪ کمتر از میانگین ۷ روز کاری قبلی است.');else if(b>0&&v<b*.7)alerts.push('افت تولید: تولید آخرین روز کاری بیش از ۳۰٪ کمتر از میانگین ۷ روز کاری قبلی است.');}
  if(workSorted.length>=3){const a=workSorted.slice(-3);if(a.every(x=>num(x.incoming)>0&&num(x.production)>0&&Math.abs(num(x.incoming)-num(x.production))/Math.max(num(x.incoming),num(x.production))>.15))alerts.push('عدم تناسب تولید و بارگیری: اختلاف بیش از ۱۵٪ در سه روز کاری متوالی مشاهده شده است.');}
  const last7=workSorted.slice(-7),prev7=workSorted.slice(-14,-7);if(last7.length===7&&prev7.length===7&&avg(prev7.map(x=>num(x.sales_tons)))>0&&avg(last7.map(x=>num(x.sales_tons)))>avg(prev7.map(x=>num(x.sales_tons)))*1.25)alerts.push('افزایش خروج موجودی: میانگین خروج ۷ روز کاری اخیر بیش از ۲۵٪ بالاتر از ۷ روز کاری قبل است.');
  const loadAvg=avg(last7.map(x=>num(x.incoming)));if(num(d.stock_difference)>0&&loadAvg>0&&num(d.stock_difference)<loadAvg*3)alerts.push('موجودی بحرانی: موجودی کمتر از بارگیری متوسط ۳ روز کاری است.');
  if(num(d.stock_difference)<0)alerts.push('موجودی منفی و نیازمند بررسی فوری است.');
  const drills=(d.drilling||[]).filter(x=>x.kind==='work').sort((a,b)=>String(a.day).localeCompare(String(b.day)));if(drills.length>=15){const base=avg(drills.slice(-15,-1).map(x=>num(x.meters))),v=num(drills[drills.length-1].meters);if(base>0&&v<base*.75)alerts.push('افت حفاری: متراژ آخرین روز ثبت‌شده بیش از ۲۵٪ کمتر از میانگین ۱۴ روز کاری قبلی است.');}else notices.push('برای ارزیابی روند حفاری حداقل ۱۵ روز کاری دارای گزارش لازم است.');
  const byDay={};(d.deliveries||[]).forEach(x=>{const z=byDay[x.day]||(byDay[x.day]={diesel:0,water:0});if(x.kind==='diesel')z.diesel+=num(x.quantity);if(x.kind==='water')z.water+=num(x.quantity);});
  const fuel=sorted.filter(x=>num(x.production)>0&&byDay[x.day]&&byDay[x.day].diesel>0),water=sorted.filter(x=>num(x.production)>0&&byDay[x.day]&&byDay[x.day].water>0);
  const fb=fuel.slice(-31,-1).map(x=>byDay[x.day].diesel/num(x.production)),wb=water.slice(-31,-1).map(x=>byDay[x.day].water/num(x.production));
  if(fuel.length&&fb.length>=10){const x=fuel[fuel.length-1];if(byDay[x.day].diesel/num(x.production)>avg(fb)*1.2)alerts.push('افزایش مصرف گازوئیل: مصرف به‌ازای هر تن بیش از ۲۰٪ بالاتر از میانگین روزهای معتبر قبلی است.');}
  if(water.length&&wb.length>=10){const x=water[water.length-1];if(byDay[x.day].water/num(x.production)>avg(wb)*1.2)alerts.push('افزایش مصرف آب: مصرف به‌ازای هر تن بیش از ۲۰٪ بالاتر از میانگین روزهای معتبر قبلی است.');}
  if(num(d.production_tons)>0&&num(d.electricity)===0)alerts.push('مصرف انرژی بدون ثبت: با وجود تولید، اطلاعات برق ماهانه ثبت نشده است.');
  if(workSorted.length&&workSorted.every(x=>num(x.production)===0))alerts.push('توقف تولید: در روزهای کاری ثبت‌شده این ماه تولیدی ثبت نشده است.');
  if(num(d.production_tons)>0&&num(d.diesel_tons)===0)notices.push('تولید ثبت شده اما مصرف گازوئیل ثبت نشده؛ در صورت مصرف واقعی اطلاعات سوخت را تکمیل کنید.');
  if(num(d.production_tons)>0&&num(d.water_tons)===0)notices.push('تولید ثبت شده اما مصرف آب ثبت نشده؛ در صورت مصرف واقعی اطلاعات آب را تکمیل کنید.');
  $('#manager-alerts').innerHTML=(alerts.length?alerts.map(a=>'<div class="manager-alert">⚠ '+a+'</div>').join(''):'<div class="manager-alert ok">✓ هشدار فعالی بر اساس داده‌های موجود شناسایی نشد.</div>')+notices.map(a=>'<div class="manager-alert">ℹ '+a+'</div>').join('');
  $('#manager-alert-count').textContent=fmt(alerts.length);window._managerPoints=days;draw(days);$('#manager-updated').textContent='آخرین دریافت: '+new Date().toLocaleTimeString('fa-IR');
 }catch(e){$('#manager-alerts').innerHTML='<div class="manager-alert">خطا در دریافت اطلاعات: '+e.message+'</div>';}
}
async function loadRange(){
 const from=$('#manager-range-start')?.value?.trim(),to=$('#manager-range-end')?.value?.trim();
 if(!from||!to){showActionFeedback('تاریخ شروع و پایان را وارد کنید.','error');return;}
 const btn=$('#manager-range-run');if(btn)btn.disabled=true;
 try{
  const r=await fetch('/api/summary-range?start_date='+encodeURIComponent(from)+'&end_date='+encodeURIComponent(to),{cache:'no-store'});
  const d=await r.json();if(!r.ok)throw new Error(d.detail||'دریافت گزارش بازه ناموفق بود');
  renderManagerCards(d,d);
  $('#manager-production').textContent=fmt(d.production_tons);$('#manager-sales').textContent=fmt(d.sales_tons);$('#manager-difference').textContent=fmt(d.stock_difference);
  $('#manager-operations').innerHTML=[['دپوی باطله',fmt(d.cadastral_waste)+' تن'],['روزهای تعطیل',fmt(d.holidays)+' روز'],['آزمایش و آتشباری',fmt(d.events)+' مورد']].map(([a,b])=>'<div class="manager-operation"><span>'+a+'</span><b>'+b+'</b></div>').join('');
  $('#manager-alerts').innerHTML='<div class="manager-alert ok">گزارش بازه '+d.period+' دریافت شد. مصرف برق و آمار کاداستر بر اساس ماه‌های درگیر در بازه محاسبه شده‌اند.</div>';
  showActionFeedback('گزارش بازه با موفقیت دریافت شد.');
 }catch(e){showActionFeedback(e.message,'error');}
 finally{if(btn)btn.disabled=false;}
}
$('#manager-range-run');if(btn)btn.disabled=true;
 try{
  const r=await fetch('/api/summary-range?start_date='+encodeURIComponent(from)+'&end_date='+encodeURIComponent(to),{cache:'no-store'});
  const d=await r.json();if(!r.ok)throw new Error(d.detail||'دریافت گزارش بازه ناموفق بود');
  const k=[['روزهای کاری',fmt(d.worked_days),'از '+fmt(d.days)+' روز ثبت‌شده'],['فروش',fmt(d.sales_tons),'تن'],['تولید سنگ‌شکن',fmt(d.production_tons),'تن'],['گازوئیل مصرفی',fmt(d.diesel_tons),'لیتر'],['آب مصرفی',fmt(d.water_tons),'لیتر'],['متراژ حفاری',fmt(d.drilling_meters),'متر'],['دپوی موجود',fmt(d.stock_difference),'تن'],['تناژ تولیدی مصالح ماهانه',fmt(d.cadastral_material),'تن']];
  const cls=['kpi-work','kpi-incoming','kpi-production','kpi-diesel','kpi-water','kpi-drilling','kpi-stock'];
  $('#manager-kpis').innerHTML=k.map(([a,b,c],i)=>'<article class="manager-kpi '+cls[i]+'"><span class="kpi-label">'+a+'</span><strong>'+b+'</strong><small>'+c+'</small></article>').join('')+'<article class="manager-kpi"><span class="kpi-label">حمل‌ونقل</span><strong>'+fmt(d.haulage_services)+' سرویس</strong><small>'+fmt(d.haulage_weight)+' تن · '+fmt(d.haulage_fare)+' تومان</small></article>';
  $('#manager-production').textContent=fmt(d.production_tons);$('#manager-sales').textContent=fmt(d.sales_tons);$('#manager-difference').textContent=fmt(d.stock_difference);
  $('#manager-operations').innerHTML=[['دپوی باطله',fmt(d.cadastral_waste)+' تن'],['تناژ تولیدی مصالح ماهانه',fmt(d.cadastral_material)+' تن'],['مصرف برق',fmt(d.electricity)+' کیلووات‌ساعت'],['روزهای تعطیل',fmt(d.holidays)+' روز'],['آزمایش و آتشباری',fmt(d.events)+' مورد'],['ماشین‌های حمل',fmt(d.haulage_trucks)]].map(([a,b])=>'<div class="manager-operation"><span>'+a+'</span><b>'+b+'</b></div>').join('');
  $('#manager-alerts').innerHTML='<div class="manager-alert ok">گزارش بازه '+d.period+' دریافت شد. برق و کاداستر بر اساس ماه‌های درگیر در بازه جمع شده‌اند.</div>';
  showActionFeedback('گزارش بازه با موفقیت دریافت شد.');
 }catch(e){showActionFeedback(e.message,'error');}
 finally{if(btn)btn.disabled=false;}
}
$('#manager-range-run')?.addEventListener('click',loadRange);
$('#manager-range-print')?.addEventListener('click',()=>{if(!$('#manager-range-start')?.value||!$('#manager-range-end')?.value){showActionFeedback('ابتدا بازه زمانی را وارد و گزارش را دریافت کنید.','error');return;}window.print();});
if($('#manager-refresh'))$('#manager-refresh').addEventListener('click',load);if($('#manager-month')){$('#manager-month').addEventListener('change',load);initMonth().then(()=>load());window.addEventListener('resize',()=>{if(window._managerPoints)draw(window._managerPoints)});}const oldDraw=draw;function redrawAfterLoad(){};
async function admin(){try{const s=await fetch('/api/settings',{cache:'no-store'});if(s.ok){const d=await s.json();$('#manager-truck').value=d.truck_weight||20;$('#manager-bucket').value=d.bucket_weight||2;$('#manager-show-reports').checked=d.show_reports!=='0';$('#manager-show-analytics').checked=d.show_analytics!=='0';}}catch(e){}}
admin();
const settingsForm=$('#manager-settings-form');
settingsForm?.addEventListener('submit',async e=>{
 e.preventDefault();
 const btn=settingsForm.querySelector('button[type="submit"]'),status=$('#manager-settings-status');
 btn.disabled=true;status.textContent='در حال ذخیره...';
 try{
  const response=await fetch(settingsForm.action,{method:'POST',body:new FormData(settingsForm),headers:{'Accept':'application/json','X-Requested-With':'XMLHttpRequest'}});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.detail||'ذخیره تنظیمات ناموفق بود ('+response.status+')');
  status.textContent=result.message||'تنظیمات با موفقیت ذخیره شد';
  await admin();showAdminDialog('ذخیره تنظیمات',status.textContent,'success');
 }catch(err){status.textContent=err.message;showAdminDialog('ذخیره تنظیمات',status.textContent,'error');}
 finally{btn.disabled=false;}
});
const createUserForm=$('#manager-create-user-form');
createUserForm?.addEventListener('submit',async e=>{
 e.preventDefault();
 const btn=createUserForm.querySelector('button[type="submit"]'),status=$('#manager-create-user-status');
 const username=String(createUserForm.elements.username?.value||'').trim();
 const password=String(createUserForm.elements.password?.value||'');
 if(!username){status.textContent='نام کاربری وارد نشده است؛ کاربری ایجاد نشد.';createUserForm.elements.username?.focus();return;}
 if(password.length<6){status.textContent='رمز عبور باید حداقل ۶ نویسه باشد؛ کاربری ایجاد نشد.';createUserForm.elements.password?.focus();return;}
 btn.disabled=true;status.textContent='در حال ایجاد کاربر...';
 try{
  const response=await fetch(createUserForm.action,{method:'POST',body:new FormData(createUserForm),headers:{'Accept':'application/json','X-Requested-With':'XMLHttpRequest'}});
  let result={};try{result=await response.json();}catch(_e){}
  if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:(Array.isArray(result.detail)?'اطلاعات واردشده معتبر نیست؛ کاربری ایجاد نشد.':'ایجاد کاربر ناموفق بود ('+response.status+')'));
  createUserForm.reset();
  status.textContent=result.message||'کاربر با موفقیت ایجاد شد.';
  showAdminDialog('ایجاد کاربر',status.textContent,'success');
  setTimeout(()=>location.reload(),1200);
 }catch(err){status.textContent=err.message||'خطا در ایجاد کاربر؛ هیچ کاربری ایجاد نشد.';showAdminDialog('ایجاد کاربر',status.textContent,'error');}
 finally{btn.disabled=false;}
});
async function clock(){try{const r=await fetch('/api/clock',{cache:'no-store'});if(r.ok){const d=await r.json();const el=document.querySelector('.manager-hero-caption b');if(el)el.textContent=d.datetime}}catch(e){}}clock();setInterval(clock,30000);
document.querySelector('.manager-bottom-nav a[href="#manager-admin"]')?.addEventListener('click',()=>{const panel=document.getElementById('manager-admin');if(panel)panel.open=true;});
})();

/* Persisted manager-wide theme preference. Dark remains the default for existing installations. */
(function(){
 async function applyManagerTheme(){
  if(!document.body.classList.contains('manager-view'))return;
  try{
   const response=await fetch('/api/settings',{cache:'no-store'});
   if(!response.ok)return;
   const settings=await response.json();
   document.body.dataset.managerTheme=settings.manager_theme==='light'?'light':'dark';
  }catch(_error){document.body.dataset.managerTheme='dark';}
 }
 applyManagerTheme();
})();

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
async function initMonth(){const el=$('#manager-month');if(!el)return;const names=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];let fallback=String(el.dataset.defaultMonth||'');let values=[];try{const r=await fetch('/api/available-months',{cache:'no-store'});if(!r.ok)throw new Error('months');const data=await r.json();fallback=String(data.current_month||fallback);values=Array.isArray(data.months)?data.months.map(String):[];}catch(e){}try{const r=await fetch('/api/clock',{cache:'no-store'});if(r.ok){const d=await r.json();const live=String(d.jalali_date||d.date||'').replaceAll('/','-').slice(0,7);if(/^\d{4}-(0[1-9]|1[0-2])$/.test(live))fallback=live;}}catch(e){}if(/^\d{4}-(0[1-9]|1[0-2])$/.test(fallback))values.unshift(fallback);values=[...new Set(values.filter(v=>/^\d{4}-(0[1-9]|1[0-2])$/.test(v)))].sort().reverse();if(!values.length)return;el.replaceChildren();values.forEach(value=>{const [y,m]=value.split('-').map(Number),o=document.createElement('option');o.value=value;o.textContent=names[m-1]+' '+y;el.appendChild(o);});el.value=fallback&&values.includes(fallback)?fallback:values[0];}
const managerSeries=[
 ['production','تولید','#efa915'],['sales','فروش','#d85b48'],['diesel','گازوئیل','#55b6e8'],['water','آب','#54c58a'],['electricity','برق','#b58bea']
];
function draw(points){
 const c=$('#manager-chart');if(!c)return;
 const selected=managerSeries.filter(([key])=>$('#manager-chart-controls [data-manager-series="'+key+'"]')?.checked);
 const legend=$('#manager-chart-legend');if(legend)legend.innerHTML=selected.map(([key,label,color])=>'<span><i style="background:'+color+'"></i> '+label+'</span>').join('');
 const w=Math.max(280,c.clientWidth),h=160,dpr=window.devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;
 const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);
 const L=42,R=8,T=12,B=22,pw=w-L-R,ph=h-T-B;
 const values=points.flatMap(p=>selected.map(([key])=>p[key])).filter(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v))).map(Number);
 const max=Math.max(1,...values)*1.12;
 x.font='9px Tahoma';x.textAlign='right';x.fillStyle='#d0c8b7';
 for(let i=0;i<4;i++){const y=T+ph*i/3;x.strokeStyle='#ffffff25';x.beginPath();x.moveTo(L,y);x.lineTo(w-R,y);x.stroke();x.fillText(fmt(max*(1-i/3)),L-5,y+3);}
 selected.forEach(([key,label,color])=>{
  x.strokeStyle=color;x.fillStyle=color;x.lineWidth=2.2;x.beginPath();let started=false;
  points.forEach((p,i)=>{const v=p[key];if(v===null||v===undefined||!Number.isFinite(Number(v))){started=false;return;}const xx=L+(points.length<2?pw/2:pw*i/(points.length-1)),yy=T+ph-(Number(v)/max)*ph;if(!started){x.moveTo(xx,yy);started=true;}else x.lineTo(xx,yy);});
  x.stroke();
  points.forEach((p,i)=>{const v=p[key];if(v===null||v===undefined||!Number.isFinite(Number(v)))return;const xx=L+(points.length<2?pw/2:pw*i/(points.length-1)),yy=T+ph-(Number(v)/max)*ph;x.beginPath();x.arc(xx,yy,2.4,0,Math.PI*2);x.fill();});
 });
 x.textAlign='center';x.fillStyle='#d0c8b7';points.forEach((p,i)=>{if(points.length<=12||i%Math.ceil(points.length/8)===0)x.fillText((p.label||'').slice(-5),L+(points.length<2?pw/2:pw*i/(points.length-1)),h-5);});
}
async function refreshManagerChart(month){
 const start=$('#manager-chart-start')?.value?.trim()||'',end=$('#manager-chart-end')?.value?.trim()||'';
 let url;
 if(start&&end)url='/api/analytics?mode=range&start_date='+encodeURIComponent(start)+'&end_date='+encodeURIComponent(end);
 else if(start||end)throw new Error('برای نمودار، تاریخ شروع و پایان را هر دو وارد کنید.');
 else url='/api/analytics?mode=daily&month='+encodeURIComponent(month);
 const response=await fetch(url,{cache:'no-store'});const data=await response.json();
 if(!response.ok)throw new Error(data.detail||'دریافت داده‌های نمودار ناموفق بود');
 window._managerPoints=data.points||[];draw(window._managerPoints);
}
function initManagerChartControls(){
 const fields=[$('#manager-chart-start'),$('#manager-chart-end')].filter(Boolean);
 fields.forEach(input=>input.addEventListener('input',()=>{
  const digits=input.value.replace(/[۰-۹]/g,ch=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch))).replace(/[٠-٩]/g,ch=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch))).replace(/\D/g,'').slice(0,8);
  input.value=digits.length>6?digits.slice(0,4)+'/'+digits.slice(4,6)+'/'+digits.slice(6):digits.length>4?digits.slice(0,4)+'/'+digits.slice(4):digits;
 }));
 fields.forEach(input=>input.addEventListener('change',()=>{if(fields.every(f=>!f.value.trim())||fields.every(f=>f.value.trim()))refreshManagerChart($('#manager-month').value).catch(e=>showActionFeedback(e.message,'error'));}));
 document.querySelectorAll('#manager-chart-controls [data-manager-series]').forEach(box=>box.addEventListener('change',()=>draw(window._managerPoints||[])));
}
function renderManagerCards(d,h={}){
 const cards=[
  ['روزهای کاری',fmt(d.worked_days),'از '+fmt(d.days||0)+' روز ثبت‌شده','kpi-work','📅'],
  ['فروش',fmt(d.sales_tons)+' تن','فروش ثبت‌شده ماه','kpi-sales','🚚'],
  ['تولید',fmt(d.production_tons)+' تن','تولید ثبت‌شده ماه','kpi-production','🏭'],
  ['گازوئیل',fmt(d.diesel_tons)+' لیتر','مصرف ثبت‌شده ماه','kpi-diesel','⛽'],
  ['آب',fmt(d.water_tons)+' لیتر','مصرف ثبت‌شده ماه','kpi-water','💧'],
  ['متراژ حفاری',fmt(d.drilling_meters)+' متر','حفاری ثبت‌شده ماه','kpi-drilling','⛏️'],
  ['دپوی موجود',fmt(d.stock_difference)+' تن','تولید منهای فروش','kpi-stock','🏔️'],
  ['سامانه کاداستر',fmt(d.cadastral_material)+' تن','تولید مصالح ثبت‌شده در کاداستر این ماه','kpi-material','🪨'],
  ['سرویس-تن',fmt(h.weight??d.haulage_weight)+' تن',fmt(h.services??d.haulage_services)+' سرویس · '+fmt(h.trucks??d.haulage_trucks)+' ماشین','kpi-haulage','🚛']
 ];
 $('#manager-kpis').innerHTML=cards.map(([label,value,note,cls,ico],i)=>'<article class="manager-kpi '+cls+'"><span class="kpi-icon">'+ico+'</span><span class="kpi-label">'+label+'</span><strong>'+value+'</strong><small>'+note+'</small>'+(i===0?'<div class="kpi-progress"><i style="width:'+Math.min(100,(d.days||0)?d.worked_days/d.days*100:0)+'%"></i></div>':'')+'</article>').join('');
}
function renderManagerAlerts(items,notices=[]){
 const host=$('#manager-alerts');if(!host)return;
 const cards=(items||[]).map(item=>{
  const ack=Number(item.acknowledged)===1;
  return '<article class="manager-alert'+(ack?' manager-alert-acknowledged':'')+'"><div class="manager-alert-message">⚠ '+esc(item.message)+'</div><div class="manager-alert-meta"><small>تاریخ ثبت: '+esc(item.created_day||'—')+'</small>'+(ack?'<span class="manager-alert-confirmed">✓ تأیید مدیر · '+esc(item.acknowledged_day||'—')+'</span>':'<button type="button" class="manager-alert-ack" data-ack-manager-alert="'+Number(item.id)+'">تأیید مدیر</button>')+'</div></article>';
 }).join('');
 const extra=(notices||[]).map(message=>'<div class="manager-alert manager-alert-notice">ℹ '+esc(message)+'</div>').join('');
 host.innerHTML=(cards||(!extra?'<div class="manager-alert ok">✓ هشدار فعالی برای این ماه ثبت نشده است.</div>':''))+extra;
 $('#manager-alert-count').textContent=fmt((items||[]).filter(x=>Number(x.acknowledged)!==1).length);
}
async function syncManagerAlerts(month,alerts){
 const response=await fetch('/api/manager-alerts/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month,alerts:alerts.map(message=>({key:message,message}))}),cache:'no-store'});
 if(!response.ok){let message='ذخیره هشدارها ناموفق بود.';try{const data=await response.json();message=data.detail||message;}catch(_){}throw new Error(message);}
 return await response.json();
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
  const ops=[['روزهای بدون بار',val(noLoad.length,'روز')],['روزهای تعطیل',val(holidays.length,'روز')],['مصرف برق',val(d.electricity,'کیلووات‌ساعت')],['آزمایش و آتشباری',val(d.events,'مورد')]];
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
  const savedAlerts=await syncManagerAlerts(month,[...new Set(alerts)]);
  renderManagerAlerts(savedAlerts.alerts,notices);
  await refreshManagerChart(month);const updated=$('#manager-updated');if(updated)updated.textContent='آخرین دریافت: '+new Date().toLocaleTimeString('fa-IR');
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
  $('#manager-operations').innerHTML=[['روزهای تعطیل',fmt(d.holidays)+' روز'],['مصرف برق',fmt(d.electricity)+' کیلووات‌ساعت'],['آزمایش و آتشباری',fmt(d.events)+' مورد']].map(([a,b])=>'<div class="manager-operation"><span>'+a+'</span><b>'+b+'</b></div>').join('');
  $('#manager-alerts').innerHTML='<div class="manager-alert ok">گزارش بازه '+d.period+' دریافت شد. مصرف برق و آمار کاداستر بر اساس ماه‌های درگیر در بازه محاسبه شده‌اند.</div>';
  showActionFeedback('گزارش بازه با موفقیت دریافت شد.');
 }catch(e){showActionFeedback(e.message,'error');}
 finally{if(btn)btn.disabled=false;}
}

$('#manager-range-run')?.addEventListener('click',loadRange);
$('#manager-range-print')?.addEventListener('click',()=>{if(!$('#manager-range-start')?.value||!$('#manager-range-end')?.value){showActionFeedback('ابتدا بازه زمانی را وارد و گزارش را دریافت کنید.','error');return;}window.print();});
initManagerChartControls();if($('#manager-refresh'))$('#manager-refresh').addEventListener('click',load);if($('#manager-month')){$('#manager-month').addEventListener('change',load);initMonth().then(()=>load());window.addEventListener('resize',()=>{if(window._managerPoints)draw(window._managerPoints)});}const oldDraw=draw;function redrawAfterLoad(){};
async function admin(){try{const s=await fetch('/api/settings',{cache:'no-store'});if(s.ok){const d=await s.json();$('#manager-truck').value=d.truck_weight||24;$('#manager-truck2').value=d.truck2_weight||18;$('#manager-bucket').value=d.bucket_weight||2;$('#manager-show-reports').checked=d.show_reports!=='0';$('#manager-show-analytics').checked=d.show_analytics!=='0';}}catch(e){}}
admin();
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-ack-manager-alert]');if(!button)return;
 const id=button.dataset.ackManagerAlert;if(!id)return;
 button.disabled=true;button.textContent='در حال ثبت...';
 try{
  const response=await fetch('/api/manager-alerts/'+encodeURIComponent(id)+'/ack',{method:'POST',cache:'no-store'});
  if(!response.ok){let message='تأیید هشدار ثبت نشد.';try{const data=await response.json();message=data.detail||message;}catch(_){}throw new Error(message);}
  await load();
 }catch(error){button.disabled=false;button.textContent='تأیید مدیر';showActionFeedback(error.message,'error');}
});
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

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
(()=>{const $=s=>document.querySelector(s),fmt=n=>Number(n||0).toLocaleString('fa-IR',{maximumFractionDigits:2}),val=(n,u='')=>fmt(n)+(u?' '+u:'');
async function initMonth(){const el=$('#manager-month');if(!el)return;const names=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];const fallback=String(el.dataset.defaultMonth||'');try{const r=await fetch('/api/available-months',{cache:'no-store'});if(!r.ok)throw new Error('months');const data=await r.json();el.replaceChildren();(data.months||[]).forEach(value=>{const [y,m]=value.split('-').map(Number);if(!y||!m)return;const o=document.createElement('option');o.value=value;o.textContent=names[m-1]+' '+y;el.appendChild(o);});el.value=data.current_month||fallback;if(!el.value&&el.options.length)el.selectedIndex=0;}catch(e){const [y,m]=fallback.split('-').map(Number);if(y&&m){const o=document.createElement('option');o.value=fallback;o.textContent=names[m-1]+' '+y;el.replaceChildren(o);}}}
function draw(points){const c=$('#manager-chart');if(!c)return;const w=Math.max(280,c.clientWidth),h=160,dpr=window.devicePixelRatio||1;c.width=w*dpr;c.height=h*dpr;const x=c.getContext('2d');x.scale(dpr,dpr);x.clearRect(0,0,w,h);const L=38,R=8,T=12,B=22,pw=w-L-R,ph=h-T-B;const vals=points.flatMap(p=>[p.production,p.sales]).filter(v=>v!=null).map(Number),max=Math.max(1,...vals)*1.12;x.font='9px Tahoma';x.textAlign='right';x.fillStyle='#d0c8b7';for(let i=0;i<4;i++){let y=T+ph*i/3;x.strokeStyle='#ffffff25';x.beginPath();x.moveTo(L,y);x.lineTo(w-R,y);x.stroke();x.fillText(fmt(max*(1-i/3)),L-5,y+3)}[['production','#efa915],['sales','#d85b48']].forEach(([k,color])=>{x.strokeStyle=color;x.lineWidth=2.4;x.beginPath();let started=false;points.forEach((p,i)=>{if(p[k]==null)return;const xx=L+(points.length<2?pw/2:pw*i/(points.length-1)),yy=T+ph-(Number(p[k]||0)/max)*ph;if(!started){x.moveTo(xx,yy);started=true}else x.lineTo(xx,yy)});x.stroke();points.forEach((p,i)=>{if(p[k]==null)return;const xx=L+(points.length<2?pw/2:pw*i/(points.length-1)),yy=T+ph-(Number(p[k]||0)/max)*ph;x.fillStyle=color;x.beginPath();x.arc(xx,yy,2.6,0,Math.PI*2);x.fill()})});x.textAlign='center';x.fillStyle='#d0c8b7';points.forEach((p,i)=>{if(points.length<=12||i%Math.ceil(points.length/8)===0)x.fillText((p.label||'').slice(-5),L+(points.length<2?pw/2:pw*i/(points.length-1)),h-5)});}
async function load(){const month=$('#manager-month').value.trim();$('#manager-status')?.textContent;try{const r=await fetch('/api/summary?month='+encodeURIComponent(month),{cache:'no-store'});if(!r.ok)throw new Error('دریافت اطلاعات ناموفق بود ('+r.status+')');const d=await r.json(),days=d.daily||[],work=days.filter(x=>x.kind==='work'),noLoad=work.filter(x=>Number(x.incoming||0)===0),holidays=days.filter(x=>x.kind==='holiday');const k=[['روزهای کاری',fmt(d.worked_days),'از '+fmt(days.length)+' روز ثبت‌شده'],['تولید سنگ‌شکن',fmt(d.production_tons),'تن'],['گازوئیل مصرفی',fmt(d.diesel_tons),'تن ثبت‌شده'],['آب مصرفی',fmt(d.water_tons),'تن ثبت‌شده'],['متراژ حفاری',fmt(d.drilling_meters),'متر'],['دپوی موجود',fmt(d.stock_difference),'تن']];const classes=['kpi-work','kpi-production','kpi-diesel','kpi-water','kpi-drilling','kpi-stock'],icons=['<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v16H3zM7 3v4m10-4v4M3 10h18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21V10l6 4v-4l6 4V5h5v16z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V4h11v17M2 21h15M7 8h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2S5 11 5 15a7 7 0 0 0 14 0c0-4-7-13-7-13Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 16l4-5 5 1 3-6 3 1-2 7h5l2 3H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9 12 3l9 6v11H3zM7 20v-6h10v6M7 9h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'];$('#manager-kpis').innerHTML=k.map(([a,b,c],i)=>'<article class="manager-kpi '+classes[i]+'"><span class="kpi-icon">'+icons[i]+'</span><span class="kpi-label">'+a+'</span><strong>'+b+'</strong><small>'+c+'</small>'+(i===0?'<div class="kpi-progress"><i style="width:'+Math.min(100,days.length?d.worked_days/days.length*100:0)+'%"></i></div>':'')+'</article>').join('');try{const hr=await fetch('/api/haulage/summary?month='+encodeURIComponent(month),{cache:'no-store'});if(hr.ok){const h=await hr.json();$('#manager-kpis').insertAdjacentHTML('beforeend','<article class="manager-kpi kpi-haulage"><span class="kpi-icon">🚛</span><span class="kpi-label">حمل‌ونقل ماه</span><strong>'+fmt(h.services)+' سرویس</strong><small>'+fmt(h.trucks)+' ماشین فعال · هزینه '+fmt(h.fare)+' تومان · وزن '+fmt(h.weight)+' تن</small></article>');}}catch(e){}$('#manager-production').textContent=fmt(d.production_tons);$('#manager-sales').textContent=fmt(d.sales_tons);$('#manager-difference').textContent=fmt(d.stock_difference);const ops=[['دپوی باطله',val(d.cadastral_waste,'تن')],['روزهای بدون بار',val(noLoad.length,'روز')],['روزهای تعطیل',val(holidays.length,'روز')],['مصرف برق',val(d.electricity,'کیلووات‌ساعت')],['دپوی مصالح',val(d.cadastral_material,'تن')],['آزمایش و آتشباری',val(d.events,'مورد')]];$('#manager-operations').innerHTML=ops.map(([a,b])=>'<div class="manager-operation"><span>'+a+'</span><b>'+b+'</b></div>').join('');const alerts=[];noLoad.forEach(x=>alerts.push('روز '+x.display_day+': روز کاری بدون ورودی بار ثبت شده است.'+(x.reason?' علت: '+x.reason:'')));if(d.stock_difference<0)alerts.push('فروش این ماه از تولید بیشتر بوده و به میزان '+fmt(Math.abs(d.stock_difference))+' تن از دپوی قبلی برداشت شده است.');if(!days.length)alerts.push('برای دوره انتخابی اطلاعات روزانه ثبت نشده است.');$('#manager-alerts').innerHTML=alerts.length?alerts.map(a=>'<div class="manager-alert">⚠ '+a+'</div>').join(''):'<div class="manager-alert ok">✓ مورد هشدار مشخصی در داده‌های این دوره پیدا نشد.</div>';$('#manager-alert-count').textContent=fmt(alerts.length);window._managerPoints=days;draw(days);$('#manager-updated').textContent='آخرین دریافت: '+new Date().toLocaleTimeString('fa-IR');}catch(e){$('#manager-alerts').innerHTML='<div class="manager-alert">خطا در دریافت اطلاعات: '+e.message+'</div>';}}
async function loadRange(){
 const from=$('#manager-range-start')?.value?.trim(),to=$('#manager-range-end')?.value?.trim();
 if(!from||!to){showActionFeedback('تاریخ شروع و پایان را وارد کنید.','error');return;}
 const btn=$('#manager-range-run');if(btn)btn.disabled=true;
 try{
  const r=await fetch('/api/summary-range?start_date='+encodeURIComponent(from)+'&end_date='+encodeURIComponent(to),{cache:'no-store'});
  const d=await r.json();if(!r.ok)throw new Error(d.detail||'دریافت گزارش بازه ناموفق بود');
  const k=[['روزهای کاری',fmt(d.worked_days),'از '+fmt(d.days)+' روز ثبت‌شده'],['ورودی سیلو',fmt(d.incoming_tons),'تن'],['تولید سنگ‌شکن',fmt(d.production_tons),'تن'],['گازوئیل مصرفی',fmt(d.diesel_tons),'لیتر ثبت‌شده'],['آب مصرفی',fmt(d.water_tons),'لیتر ثبت‌شده'],['متراژ حفاری',fmt(d.drilling_meters),'متر'],['دپوی موجود',fmt(d.stock_difference),'تن']];
  const cls=['kpi-work','kpi-incoming','kpi-production','kpi-diesel','kpi-water','kpi-drilling','kpi-stock'];
  $('#manager-kpis').innerHTML=k.map(([a,b,c],i)=>'<article class="manager-kpi '+cls[i]+'"><span class="kpi-label">'+a+'</span><strong>'+b+'</strong><small>'+c+'</small></article>').join('')+'<article class="manager-kpi"><span class="kpi-label">حمل‌ونقل</span><strong>'+fmt(d.haulage_services)+' سرویس</strong><small>'+fmt(d.haulage_weight)+' تن · '+fmt(d.haulage_fare)+' تومان</small></article>';
  $('#manager-production').textContent=fmt(d.production_tons);$('#manager-sales').textContent=fmt(d.sales_tons);$('#manager-difference').textContent=fmt(d.stock_difference);
  $('#manager-operations').innerHTML=[['دپوی باطله',fmt(d.cadastral_waste)+' تن'],['دپوی مصالح',fmt(d.cadastral_material)+' تن'],['مصرف برق',fmt(d.electricity)+' کیلووات‌ساعت'],['روزهای تعطیل',fmt(d.holidays)+' روز'],['آزمایش و آتشباری',fmt(d.events)+' مورد'],['ماشین‌های حمل',fmt(d.haulage_trucks)]].map(([a,b])=>'<div class="manager-operation"><span>'+a+'</span><b>'+b+'</b></div>').join('');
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
  const response=await fetch(settingsForm.action,{method:'POST',body:new FormData(settingsForm),redirect:'follow'});
  if(!response.ok)throw new Error('ذخیره تنظیمات ناموفق بود ('+response.status+')');
  status.textContent='تنظیمات با موفقیت ذخیره شد';
  await admin();
 }catch(err){status.textContent=err.message;}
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
  const response=await fetch(createUserForm.action,{method:'POST',body:new FormData(createUserForm),headers:{'Accept':'application/json'}});
  let result={};try{result=await response.json();}catch(_e){}
  if(!response.ok)throw new Error(typeof result.detail==='string'?result.detail:(Array.isArray(result.detail)?'اطلاعات واردشده معتبر نیست؛ کاربری ایجاد نشد.':'ایجاد کاربر ناموفق بود ('+response.status+')'));
  status.textContent=result.message||'کاربر با موفقیت ایجاد شد.';
  createUserForm.reset();
  setTimeout(()=>location.reload(),900);
 }catch(err){status.textContent=err.message||'خطا در ایجاد کاربر؛ هیچ کاربری ایجاد نشد.';}
 finally{btn.disabled=false;}
});
async function clock(){try{const r=await fetch('/api/clock',{cache:'no-store'});if(r.ok){const d=await r.json();const el=document.querySelector('.manager-hero-caption b');if(el)el.textContent=d.datetime}}catch(e){}}clock();setInterval(clock,30000);
document.querySelector('.manager-bottom-nav a[href="#manager-admin"]')?.addEventListener('click',()=>{const panel=document.getElementById('manager-admin');if(panel)panel.open=true;});
})();
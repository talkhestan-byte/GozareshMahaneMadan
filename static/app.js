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
function buildMonthOptions(el,current,history){const names=['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(current))return;let [y,m]=current.split('-').map(Number);const values=[];for(let i=0;i<=history;i++){let yy=y,mm=m-i;while(mm<1){mm+=12;yy--;}values.push({value:yy+'-'+String(mm).padStart(2,'0'),year:yy,month:mm});}el.replaceChildren();values.forEach(x=>{const o=document.createElement('option');o.value=x.value;o.textContent=names[x.month-1]+' '+x.year;el.appendChild(o);});el.value=current;}
async function initReportMonth(){const selectors=['#month','#analysis-month','#cadastral-form select[name="month"]','#monthly-electricity-form select[name="month"]','select[data-month-picker]'];let current='';try{const r=await fetch('/api/available-months',{cache:'no-store'});if(r.ok){const d=await r.json();current=String(d.current_month||'');}}catch(e){}const fallback=document.querySelector('#month')?.dataset.defaultMonth||document.querySelector('[data-date-month]')?.dataset.defaultMonth||'';if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(current))current=fallback;for(const el of [...new Set(selectors.flatMap(s=>Array.from(document.querySelectorAll(s))))]){const history=3;buildMonthOptions(el,'1405-09',history);}}
function initDailyDatePickers(){const today=String(document.querySelector('[data-date-value]')?.value||'');const parts=today.split('-').map(Number),ty=parts[0],tm=parts[1],td=parts[2];document.querySelectorAll('select[data-date-month]').forEach(monthEl=>{const key=monthEl.dataset.dateMonth,dayEl=document.querySelector('[data-date-day="'+key+'"]'),hidden=document.querySelector('[data-date-value="'+key+'"]');if(!dayEl||!hidden)return;const fallback='1405-09';const history=3;buildMonthOptions(monthEl,fallback,history);function sync(reset){const [y,m]=String(monthEl.value||fallback).split('-').map(Number);if(!y||!m)return;const count=m<=6?31:(m<=11?30:29);const old=Number(dayEl.value),initial=(y===ty&&m===tm)?td:1;const day=reset?initial:(old||initial);dayEl.replaceChildren();for(let n=1;n<=count;n++){const o=document.createElement('option');o.value=String(n).padStart(2,'0');o.textContent=n.toLocaleString('fa-IR');dayEl.appendChild(o);}dayEl.value=String(Math.min(day,count)).padStart(2,'0');hidden.value=monthEl.value+'-'+dayEl.value;}monthEl.addEventListener('change',()=>sync(true));dayEl.addEventListener('change',()=>{hidden.value=monthEl.value+'-'+dayEl.value;});sync(false);});}
const $=s=>document.querySelector(s);const fmt=n=>Number(n||0).toLocaleString('fa-IR',{maximumFractionDigits:2});document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>{document.querySelectorAll('.nav,.panel').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('#'+b.dataset.tab).classList.add('active')}));async function applyOperatorVisibility(){try{const r=await fetch('/api/settings',{cache:'no-store'});if(!r.ok)return;const s=await r.json();const states=[['[data-operator-report-button]',s.show_reports==='1'],['[data-operator-analytics-button]',s.show_analytics==='1']];states.forEach(([selector,enabled])=>document.querySelectorAll(selector).forEach(x=>{x.hidden=false;x.classList.toggle('operator-disabled',!enabled);x.setAttribute('aria-disabled',String(!enabled));if(enabled){x.removeAttribute('tabindex');}else{x.setAttribute('tabindex','-1');}}));}catch(e){}}document.addEventListener('click',e=>{const b=e.target.closest('.operator-disabled');if(b){e.preventDefault();e.stopImmediatePropagation();}},true);applyOperatorVisibility();async function load(){const month=$('#month')?.value||'1405-01';const r=await fetch('/api/summary?month='+encodeURIComponent(month));if(!r.ok)return;const d=await r.json();const icons={
production:'<img src="/static/icons/rock.svg" alt="سنگ تولید" />',
incoming:'<img src="/static/icons/silo.svg" alt="سیلو" />',
days:'<img src="/static/icons/dump-truck.svg" alt="کامیون" />',
drilling:'<img src="/static/icons/excavator.svg" alt="بیل مکانیکی" />',
water:'<img src="/static/icons/water.svg" alt="آب" />',
diesel:'<img src="/static/icons/diesel.svg" alt="گازوئیل" />',
electricity:'⚡',sales:'<img src="/static/icons/rock.svg" alt="فروش" />',stock:'<img src="/static/icons/stockpile.svg" alt="دپو" />'
};
const items=[['days','روزهای کاری',fmt(d.worked_days)],['production','تولید',fmt(d.production_tons)+' تن'],['sales','فروش ماهانه',fmt(d.sales_tons)+' تن'],['stock','دپوی موجود',fmt(d.stock_difference)+' تن'],['diesel','گازوئیل',fmt(d.diesel_tons)+' لیتر'],['water','آب مصرفی',fmt(d.water_tons)+' لیتر'],['drilling','حفاری',fmt(d.drilling_meters)+' متر'],['electricity','مصرف برق ماهانه',fmt(d.electricity)+' کیلووات‌ساعت']];
window.__dailyRows=d.daily;window.__currentJalaliMonth=d.current_month;$('#cards').innerHTML=items.map(x=>'<div class="metric metric-'+x[0]+'"><span class="metric-icon">'+icons[x[0]]+'</span><span class="metric-label">'+x[1]+'</span><strong>'+x[2]+'</strong></div>').join('');try{const hr=await fetch('/api/haulage/summary?month='+encodeURIComponent(month),{cache:'no-store'});if(hr.ok){const h=await hr.json();$('#cards').insertAdjacentHTML('beforeend','<div class="metric metric-haulage"><span class="metric-icon">🚛</span><span class="metric-label">سرویس-تن</span></div>');}}catch(e){}$('#daily-table tbody').innerHTML=d.daily.map(x=>'<tr><td>'+x.display_day+'</td><td>'+({work:'کاری',holiday:'تعطیل',work_no_load:'بدون بار'}[x.kind]||x.kind)+'</td><td>'+fmt(Number(x.truck_count||0)+Number(x.truck2_count||0))+'</td><td>'+fmt(x.bucket_count)+'</td><td>'+fmt(x.incoming)+'</td><td>'+fmt(x.production)+'</td><td>'+fmt(x.sales_tons)+'</td><td><button type="button" class="raised daily-edit-btn" data-edit-day="'+x.day+'">ویرایش</button></td></tr>').join('');$('#delivery-list').innerHTML='<h2>محموله‌های ثبت‌شده</h2>'+table(d.deliveries,['display_day','kind','quantity','unit','note']);$('#drilling-list').innerHTML='<h2>سوابق حفاری</h2>'+table(d.drilling,['display_day','kind','holes','meters','workers','part_time','leave_count','reason']);$('#events-list').innerHTML='<h2>سوابق آزمایش و آتشباری</h2>'+table(d.events_list,['display_day','kind','sample_no','description']);window.__cadastralRows=d.cadastral||[];const cl=$('#cadastral-list');if(cl)cl.innerHTML=renderCadastral(window.__cadastralRows,d.production_tons);const cmonth=cadastralForm?.elements.month;if(cmonth){cmonth.value=month;updateCadastralMonthlyProduction(month);}const ef=$('#monthly-electricity-form');if(ef){ef.elements.start_date.value=d.electricity_record?.start_day?formatJalaliDay(d.electricity_record.start_day):'';ef.elements.end_date.value=d.electricity_record?.end_day?formatJalaliDay(d.electricity_record.end_day):'';ef.elements.kwh.value=d.electricity_record?.kwh??'';ef.elements.note.value=d.electricity_record?.note??'';}}function esc(v){return String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");}
function renderCadastral(rows,productionTons=0){
 if(!rows.length)return '<p>برای این ماه رکورد کاداستری ثبت نشده است.</p>';
 const canEdit=window.MINE_PERMISSIONS?.['cadastral.edit']!==false;
 const grouped={};rows.forEach(x=>{const g=grouped[x.month]||(grouped[x.month]={waste:0});if(x.kind==='waste')g.waste+=Number(x.tonnage||0);});
 return '<div class="table-wrap"><table><thead><tr><th>ماه</th><th>تولید ماهانه (تن)</th><th>دپوی باطله (تن)</th><th>تناژ کل (تن)</th>'+(canEdit?'<th>عملیات</th>':'')+'</tr></thead><tbody>'+Object.entries(grouped).map(([month,x])=>'<tr><td>'+esc(month)+'</td><td>'+fmt(productionTons)+'</td><td>'+fmt(x.waste)+'</td><td><b>'+fmt(Number(productionTons||0)+x.waste)+'</b></td>'+(canEdit?'<td><button type="button" class="raised" data-edit-cad-month="'+esc(month)+'">ویرایش</button></td>':'')+'</tr>').join('')+'</tbody></table></div>';
}
const cadastralForm=$('#cadastral-form'),cadastralCancel=$('#cadastral-cancel');
async function updateCadastralMonthlyProduction(month){const out=$('#cadastral-monthly-production');if(!out||!month)return;out.textContent='...';try{const r=await fetch('/api/summary?month='+encodeURIComponent(month),{cache:'no-store'});if(!r.ok)throw new Error();const d=await r.json();out.textContent=fmt(d.production_tons)+' تن';}catch(e){out.textContent='خطا در دریافت';}}
cadastralForm?.elements.month?.addEventListener('change',e=>updateCadastralMonthlyProduction(e.target.value));
$('#cadastral-list')?.addEventListener('click',e=>{const b=e.target.closest('[data-edit-cad-month]');if(!b)return;const rows=(window.__cadastralRows||[]).filter(x=>x.month===b.dataset.editCadMonth);cadastralForm.elements.month.value=b.dataset.editCadMonth;updateCadastralMonthlyProduction(b.dataset.editCadMonth);cadastralForm.elements.waste_tonnage.value=rows.filter(x=>x.kind==='waste').reduce((a,x)=>a+Number(x.tonnage||0),0);$('#cadastral-save').textContent='ذخیره ویرایش';cadastralCancel.hidden=false;cadastralForm.scrollIntoView({behavior:'smooth',block:'start'});});
cadastralCancel?.addEventListener('click',()=>{cadastralForm.reset();cadastralForm.elements.waste_tonnage.value='';$('#cadastral-save').textContent='ثبت آمار';cadastralCancel.hidden=true;});
function table(a,keys){if(!a.length)return '<p>هنوز اطلاعاتی ثبت نشده است.</p>';return '<div class="table-wrap"><table><thead><tr>'+keys.map(k=>'<th>'+k+'</th>').join('')+'</tr></thead><tbody>'+a.map(x=>'<tr>'+keys.map(k=>'<td>'+String(x[k]??'')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'}const drillingForm=document.querySelector('#drilling form');
drillingForm?.addEventListener('input',e=>{
 if(!e.target.matches('[name^="hole_count_"],[name^="hole_depth_"]'))return;
 const groups=[1,2,3,4].map(i=>({count:Number(drillingForm.elements['hole_count_'+i].value||0),depth:Number(drillingForm.elements['hole_depth_'+i].value||0)}));
 drillingForm.elements.holes.value=groups.filter(g=>g.count>0&&g.depth>0).map(g=>g.count+' گمانه × '+g.depth+' متر').join('؛ ');
 drillingForm.elements.meters.value=groups.reduce((s,g)=>s+g.count*g.depth,0).toFixed(2);
});
drillingForm?.addEventListener('submit',e=>{
 const groups=[1,2,3,4].map(i=>({count:Number(drillingForm.elements['hole_count_'+i].value||0),depth:Number(drillingForm.elements['hole_depth_'+i].value||0)}));
 if(groups.some(g=>g.count>0&&g.depth<=0)){e.preventDefault();alert('برای هر گروهی که تعداد گمانه وارد می‌کنید، عمق گمانه را هم وارد کنید.');return;}
 if(!groups.some(g=>g.count>0)){e.preventDefault();alert('تعداد و عمق حداقل یک گروه گمانه را وارد کنید.');return;}
 drillingForm.elements.holes.value=groups.filter(g=>g.count>0).map(g=>g.count+' گمانه × '+g.depth+' متر').join('؛ ');
 drillingForm.elements.meters.value=groups.reduce((s,g)=>s+g.count*g.depth,0).toFixed(2);
});
const dailyForm=$('#daily-form');const dailyCancel=$('#daily-cancel-edit');
const dailyCreateModal=$('#daily-create-modal');
function closeDailyCreateModal(){if(dailyCreateModal)dailyCreateModal.hidden=true;}
$('#open-daily-modal')?.addEventListener('click',()=>{if(dailyCreateModal){dailyCreateModal.hidden=false;dailyCreateModal.querySelector('input[name="day"]')?.focus();}});
dailyCreateModal?.querySelectorAll('[data-close-daily-modal]').forEach(b=>b.addEventListener('click',closeDailyCreateModal));
dailyCreateModal?.addEventListener('click',e=>{if(e.target===dailyCreateModal)closeDailyCreateModal();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&dailyCreateModal&&!dailyCreateModal.hidden)closeDailyCreateModal();});
function clearDailyEdit(){if(!dailyForm)return;dailyForm.reset();dailyForm.elements.original_day.value='';dailyForm.elements.day.value=document.querySelector('#month')?.value+'-01'||'';$('#daily-save').textContent='ذخیره گزارش روز';dailyCancel.hidden=true;}$('#daily-table tbody')?.addEventListener('click',e=>{const b=e.target.closest('[data-edit-day]');if(!b)return;const iso=b.dataset.editDay;const month=$('#month')?.value||'';const display=iso.split('-');const row=(window.__dailyRows||[]).find(x=>x.day===iso);const dateText=row?.display_day||'';if(!row)return;const currentMonth=window.__currentJalaliMonth||month;const rowMonth=dateText.slice(0,7).replaceAll('/','-');const monthIndex=v=>{const p=String(v||'').slice(0,7).split('-').map(Number);return p[0]*12+p[1];};const age=monthIndex(currentMonth)-monthIndex(rowMonth);const allowedHistorical=['1405-06','1405-07','1405-08','1405-09'].includes(rowMonth);if(!allowedHistorical){alert('ویرایش گزارش روزانه فقط برای شهریور تا آذر ۱۴۰۵ مجاز است.');return;}dailyForm.elements.original_day.value=dateText.replaceAll('/','-');dailyForm.elements.day.value=dateText.replaceAll('/','-');['kind','work_fraction','reason','truck_count','truck_weight','truck2_count','truck2_weight','bucket_count','bucket_weight','production','sales_tons','insured_workers','meal_count_per_person','meal_type','notes'].forEach(k=>{if(dailyForm.elements[k])dailyForm.elements[k].value=row[k]??'';});$('#daily-save').textContent='ذخیره تغییرات گزارش';dailyCancel.hidden=false;document.querySelector('[data-tab="daily"]')?.click();dailyForm.scrollIntoView({behavior:'smooth',block:'start'});});dailyCancel?.addEventListener('click',clearDailyEdit);$('#refresh')?.addEventListener('click',load);$('#month')?.addEventListener('change',load);async function settings(){const r=await fetch('/api/settings',{cache:'no-store'});if(!r.ok)return;const d=await r.json();if($('#set-truck'))$('#set-truck').value=d.truck_weight??'24';if($('#set-truck2'))$('#set-truck2').value=d.truck2_weight??'18';if($('#set-bucket'))$('#set-bucket').value=d.bucket_weight??'2';if($('#truck_weight'))$('#truck_weight').value=d.truck_weight??'24';if($('#truck2_weight'))$('#truck2_weight').value=d.truck2_weight??'18';if($('#bucket_weight'))$('#bucket_weight').value=d.bucket_weight??'2';if($('#set-show-reports'))$('#set-show-reports').checked=d.show_reports==='1';if($('#set-show-analytics'))$('#set-show-analytics').checked=d.show_analytics==='1';}initReportMonth().then(()=>{initDailyDatePickers();load();}).catch(()=>{initDailyDatePickers();load();});settings();

const analysisSeries=[['production','تولید','#1769aa'],['sales','فروش','#c34c36'],['diesel','گازوئیل','#d47718'],['water','آب','#168caa'],['electricity','برق','#8a4ab5']];
let analysisCurrentMonth='';
function drawAnalysis(points){
 const canvas=$('#analysis-chart');if(!canvas)return;
 const selected=analysisSeries.filter(([key])=>$('#analysis-chart-controls [data-analysis-series="'+key+'"]')?.checked);
 const legend=$('#analysis-summary');if(legend)legend.innerHTML=selected.map(([key,label,color])=>'<span><i style="background:'+color+'"></i>'+label+'</span>').join('');
 const rect=canvas.getBoundingClientRect(),w=Math.max(320,rect.width),h=360,dpr=window.devicePixelRatio||1;
 canvas.width=w*dpr;canvas.height=h*dpr;canvas.style.height=h+'px';const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
 const L=48,R=18,T=24,B=48,pw=w-L-R,ph=h-T-B;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#d5d5d5';ctx.lineWidth=1;
 const values=points.flatMap(p=>selected.map(([key])=>p[key])).filter(v=>v!==null&&v!==undefined&&Number.isFinite(Number(v))).map(Number);
 const max=Math.max(1,...values)*1.12;
 ctx.fillStyle='#333';ctx.font='12px Tahoma';ctx.textAlign='right';
 for(let i=0;i<=4;i++){const y=T+ph*i/4;ctx.beginPath();ctx.moveTo(L,y);ctx.lineTo(w-R,y);ctx.stroke();ctx.fillText(fmt(max*(1-i/4)),L-7,y+4);}
 ctx.textAlign='center';points.forEach((p,i)=>{if(points.length<=15||i%Math.ceil(points.length/12)===0){const x=L+(points.length<2?pw/2:pw*i/(points.length-1));ctx.fillText(p.label||'',x,h-18);}});
 selected.forEach(([key,label,color])=>{
  ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=2.5;ctx.beginPath();let started=false;
  points.forEach((p,i)=>{const v=p[key];if(v===null||v===undefined||!Number.isFinite(Number(v))){started=false;return;}const x=L+(points.length<2?pw/2:pw*i/(points.length-1)),y=T+ph-(Number(v)/max)*ph;if(!started){ctx.moveTo(x,y);started=true;}else ctx.lineTo(x,y);});
  ctx.stroke();
  points.forEach((p,i)=>{const v=p[key];if(v===null||v===undefined||!Number.isFinite(Number(v)))return;const x=L+(points.length<2?pw/2:pw*i/(points.length-1)),y=T+ph-(Number(v)/max)*ph;ctx.beginPath();ctx.arc(x,y,3.5,0,Math.PI*2);ctx.fill();});
 });
}
async function refreshAnalysis(){
 const start=$('#analysis-start')?.value?.trim()||'',end=$('#analysis-end')?.value?.trim()||'';
 let url;
 if(start&&end)url='/api/analytics?mode=range&start_date='+encodeURIComponent(start)+'&end_date='+encodeURIComponent(end);
 else url='/api/analytics?mode=daily&month='+encodeURIComponent(analysisCurrentMonth||$('#month')?.value||'');
 const note=$('#analysis-note');if(note)note.textContent='در حال دریافت داده‌ها...';
 try{const response=await fetch(url,{cache:'no-store'}),data=await response.json();if(!response.ok)throw new Error(data.detail||'دریافت داده‌های نمودار ناموفق بود');window._analysisPoints=data.points||[];drawAnalysis(window._analysisPoints);if(note)note.textContent='دوره: '+(data.period||'')+' | نقاط: '+window._analysisPoints.length+(start&&end?' | بازه انتخابی':' | ماه جاری');}
 catch(error){if(note)note.textContent=error.message;}
}
function initAnalysisChartControls(){
 const fields=[$('#analysis-start'),$('#analysis-end')].filter(Boolean);
 fields.forEach(input=>input.addEventListener('input',()=>{
  const digits=input.value.replace(/[۰-۹]/g,ch=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch))).replace(/[٠-٩]/g,ch=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch))).replace(/\\D/g,'').slice(0,8);
  input.value=digits.length>6?digits.slice(0,4)+'/'+digits.slice(4,6)+'/'+digits.slice(6):digits.length>4?digits.slice(0,4)+'/'+digits.slice(4):digits;
 }));
 fields.forEach(input=>input.addEventListener('change',refreshAnalysis));
 document.querySelectorAll('#analysis-chart-controls [data-analysis-series]').forEach(box=>box.addEventListener('change',()=>drawAnalysis(window._analysisPoints||[])));
}
async function initAnalysisChart(){
 analysisCurrentMonth=$('#month')?.value||'';
 try{const response=await fetch('/api/available-months',{cache:'no-store'});if(response.ok){const data=await response.json();if(/^\\d{4}-(0[1-9]|1[0-2])$/.test(String(data.current_month||'')))analysisCurrentMonth=String(data.current_month);}}catch(_error){}
 initAnalysisChartControls();await refreshAnalysis();
}
initAnalysisChart();
window.addEventListener('resize',()=>{if($('#analytics')?.classList.contains('active'))drawAnalysis(window._analysisPoints||[]);});
document.querySelector('[data-tab="analytics"]')?.addEventListener('click',()=>setTimeout(refreshAnalysis,0));

async function refreshServerClock(){
 const el=$('#server-clock');if(!el)return;
 try{const r=await fetch('/api/clock',{cache:'no-store'});if(!r.ok)throw new Error();const d=await r.json();el.textContent='تاریخ و ساعت سرور: '+d.datetime;el.title='منطقه زمانی سیستم سرور: '+d.timezone;}
 catch(e){el.textContent='ساعت سرور در دسترس نیست';}
}
refreshServerClock();setInterval(refreshServerClock,1000);

/* Manager permission editor */
const permissionLabels={
'dashboard.view':'مشاهده داشبورد','analytics.view':'مشاهده گزارش و تحلیل',
'daily.view':'مشاهده اطلاعات روزانه','daily.create':'ثبت اطلاعات روزانه','daily.edit':'ویرایش اطلاعات روزانه',
'delivery.view':'مشاهده سوخت و آب','delivery.create':'ثبت سوخت و آب',
'drilling.view':'مشاهده حفاری','drilling.create':'ثبت حفاری',
'events.view':'مشاهده آزمایش و آتشباری','events.create':'ثبت آزمایش و آتشباری',
'cadastral.view':'مشاهده کاداستر و دپو','cadastral.create':'ثبت کاداستر و دپو','cadastral.edit':'ویرایش کاداستر تا یک ماه گذشته', 'haulage.view':'مشاهده حمل‌ونقل','haulage.service.create':'ثبت سرویس حمل','haulage.service.edit':'ویرایش سرویس حمل','haulage.truck.manage':'مدیریت ماشین‌های حمل','haulage.project.manage':'مدیریت پروژه‌های حمل','haulage.report.view':'مشاهده گزارش حمل','haulage.report.print':'چاپ گزارش حمل'};
async function loadUserPermissions(){
 const host=$('#users-list');if(!host)return;
 const r=await fetch('/api/users');if(!r.ok)return;
 const users=await r.json();
 host.innerHTML='<h2>مدیریت دسترسی کاربران</h2>'+users.filter(u=>u.role!=='manager').map(u=>'<div class="permission-user"><h3>'+u.username+'</h3><div class="permission-grid">'+Object.entries(permissionLabels).map(([k,label])=>'<label><input type="checkbox" data-perm="'+k+'" '+(u.permissions?.[k]?'checked':'')+'> '+label+'</label>').join('')+'</div><button class="raised primary" data-save-permissions="'+u.id+'">ذخیره دسترسی‌ها</button><span class="permission-status" id="permission-status-'+u.id+'"></span></div>').join('');
 host.querySelectorAll('[data-save-permissions]').forEach(btn=>btn.addEventListener('click',async()=>{
  const uid=btn.dataset.savePermissions,wrap=btn.closest('.permission-user'),data={};
  wrap.querySelectorAll('[data-perm]').forEach(x=>data[x.dataset.perm]=x.checked);
  btn.disabled=true;
  try{const response=await fetch('/users/'+uid+'/permissions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const result=await response.json();if(!response.ok)throw new Error(result.detail||'خطا');$('#permission-status-'+uid).textContent='ذخیره شد';}
  catch(e){$('#permission-status-'+uid).textContent=e.message;}
  finally{btn.disabled=false;}
 }));
}
loadUserPermissions();

function applyOperatorPermissions(){
 const p=window.MINE_PERMISSIONS||{};
 const map={dashboard:'dashboard.view',analytics:'analytics.view',daily:'daily.view',delivery:'delivery.view',drilling:'drilling.view',events:'events.view',cadastral:'cadastral.view'};
 Object.entries(map).forEach(([tab,key])=>{
  if(p[key]===false){
   document.querySelectorAll('[data-tab="'+tab+'"]').forEach(x=>x.hidden=true);
   const panel=$('#'+tab);if(panel)panel.hidden=true;
  }
  const panel=$('#'+tab);
  if(panel&&tab!=='dashboard'&&p[key]===true&&panel.querySelector('form')){
   const createKey=tab+'.create';
   if(p[createKey]===false)panel.querySelectorAll('form').forEach(x=>x.hidden=true);
  }
  if(tab==='daily'&&panel&&p['daily.edit']===false){/* daily create remains available; edit of existing dates is enforced by server */}
 });
 const first=document.querySelector('.sidebar button.nav:not([hidden])');
 if(first&&!document.querySelector('.sidebar button.nav.active:not([hidden])'))first.click();
}
applyOperatorPermissions();


/* Unified day editor: daily + all same-day fuel/water, drilling and event rows. */
(function(){
 const tableFields={
  deliveries:[['kind','نوع','select','diesel|گازوئیل,water|آب'],['quantity','مقدار','number'],['unit','واحد','text'],['note','توضیحات','text']],
  drilling:[['holes','تعداد و عمق گمانه‌ها','text'],['meters','متراژ کل','number'],['workers','پرسنل','number'],['part_time','نفر-روز نیمه‌وقت','number'],['leave_count','مرخصی','number'],['kind','وضعیت','select','work|کاری,holiday|تعطیل,stopped|توقف'],['reason','علت / توضیح','text']],
  events:[['kind','نوع رویداد','select','standard|آزمایش استاندارد,outsourced|آزمایش برون‌سپاری,blast|آتشباری'],['sample_no','شماره نمونه / نوبت','text'],['description','شرح','text']]
 };
 const dailyFields=[['kind','وضعیت روز','select','work|روز کاری,holiday|تعطیل,work_no_load|روز کاری بدون بار'],['work_fraction','میزان کارکرد','select','1|کار کامل (۱ روز),0.5|نیمه‌وقت (نصف روز),0|بدون کار (صفر)'],['truck_count','تعداد کامیون ۱','number'],['truck_weight','وزن کامیون ۱ (تن)','number'],['truck2_count','تعداد کامیون ۲','number'],['truck2_weight','وزن کامیون ۲ (تن)','number'],['bucket_count','تعداد پاکت لودر','number'],['bucket_weight','وزن هر پاکت (تن)','number'],['production','تناژ تولید (تن)','number'],['sales_tons','میزان فروش (تن)','number'],['insured_workers','کارگران بیمه‌شده','number'],['meal_count_per_person','غذا به‌ازای هر نفر','number'],['meal_type','نوع غذا','text'],['reason','علت کاهش بار یا تعطیلی','text'],['notes','توضیحات','text']];
 function field(name,label,type,value,options){
  const v=esc(value??'');
  if(type==='select')return '<label>'+label+'<select data-field="'+name+'">'+options.split(',').map(x=>{const p=x.split('|');return '<option value="'+p[0]+'" '+(String(value)===p[0]?'selected':'')+'>'+p[1]+'</option>';}).join('')+'</select></label>';
  return '<label>'+label+'<input data-field="'+name+'" type="'+type+'" '+(type==='number'?'min="0" step="0.01"':'')+' value="'+v+'"></label>';
 }
 function renderRows(key,items){
  return '<h3>'+({deliveries:'سوخت و آب',drilling:'حفاری',events:'آزمایش و آتشباری'}[key])+'</h3>'+(items.length?items.map((item,i)=>'<div class="day-edit-record" data-row="'+key+'" data-id="'+item.id+'"><b>رکورد '+(i+1)+'</b><div class="form-grid">'+tableFields[key].map(f=>field(f[0],f[1],f[2],item[f[0]],f[3])).join('')+'</div></div>').join(''):'<p class="hint">برای این تاریخ رکوردی ثبت نشده است.</p>');
 }
 function formatJalaliDay(iso){
  const match=String(iso||'').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(!match)return String(iso||'');
  const date=new Date(Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3]),12));
  const parts=new Intl.DateTimeFormat('en-u-ca-persian-nu-latn',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'UTC'}).formatToParts(date);
  const part=type=>parts.find(x=>x.type===type)?.value||'';
  return part('year')+'/'+part('month')+'/'+part('day');
 }
 async function openEditor(day){
  const r=await fetch('/api/day/'+encodeURIComponent(day)+'/edit');const d=await r.json();if(!r.ok)throw new Error(d.detail||'دریافت اطلاعات ناموفق بود');
  let modal=document.getElementById('unified-day-editor');
  if(!modal){modal=document.createElement('div');modal.id='unified-day-editor';modal.className='day-edit-overlay';document.body.appendChild(modal);}
  const jalali=(window.__dailyRows||[]).find(x=>x.day===day)?.display_day||d.daily.display_day||formatJalaliDay(day);modal.innerHTML='<div class="day-edit-dialog"><div class="section-head"><h2>ویرایش یکپارچه روز '+esc(jalali)+'</h2><button type="button" class="raised" data-close-day-edit>بستن</button></div><form id="unified-day-form"><h3>ثبت روزانه</h3><div class="form-grid">'+dailyFields.map(f=>field(f[0],f[1],f[2],d.daily[f[0]],f[3])).join('')+'</div>'+renderRows('deliveries',d.deliveries)+renderRows('drilling',d.drilling)+renderRows('events',d.events)+'<div class="daily-form-actions"><button class="raised primary" type="submit">ذخیره همه تغییرات روز</button><button class="raised" type="button" data-close-day-edit>انصراف</button></div><p class="hint">اطلاعات کاداستر و برق ماهانه در این ویرایش روزانه تغییر نمی‌کند.</p></form></div>';
  modal.hidden=false;modal.classList.add('is-open');const dialog=modal.querySelector('.day-edit-dialog');
  modal.querySelectorAll('[data-close-day-edit]').forEach(b=>b.addEventListener('click',()=>modal.remove()));
  modal.querySelector('#unified-day-form').addEventListener('submit',async e=>{
   e.preventDefault();const btn=e.submitter;btn.disabled=true;
   const form=modal.querySelector('#unified-day-form'),read=(root,fields)=>Object.fromEntries(fields.map(f=>[f[0],root.querySelector('[data-field="'+f[0]+'"]').value]));
   const payload={daily:read(form,dailyFields)};
   for(const key of Object.keys(tableFields))payload[key]=Array.from(form.querySelectorAll('[data-row="'+key+'"]')).map(row=>({id:Number(row.dataset.id),...read(row,tableFields[key])}));
   try{const response=await fetch('/api/day/'+encodeURIComponent(day)+'/edit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});const result=await response.json();if(!response.ok)throw new Error(result.detail||'ذخیره ناموفق بود');modal.remove();await load();alert('تمام اطلاعات این روز ذخیره شد.');}
   catch(err){alert(err.message);btn.disabled=false;}
  });
 }
 document.querySelector('#daily-table tbody')?.addEventListener('click',async e=>{
  const b=e.target.closest('[data-edit-day]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();
  if(window.MINE_PERMISSIONS?.['daily.edit']===false){alert('مجوز ویرایش اطلاعات روزانه ندارید.');return;}
  try{await openEditor(b.dataset.editDay);}catch(err){alert(err.message);}
 },true);
})();


const logoutForm=document.getElementById('logout-form');
logoutForm?.addEventListener('submit',()=>{try{window.close();}catch(_e){}});


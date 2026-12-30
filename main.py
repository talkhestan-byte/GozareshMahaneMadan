from pathlib import Path
import sqlite3, secrets, hashlib, hmac, os, sys, json
from datetime import date, datetime, timedelta
from fastapi import FastAPI, Request, Form, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
import jdatetime

FROZEN=bool(getattr(sys,'frozen',False))
NO_LOGIN=False  # Authentication enabled for normal operation
BASE=Path(sys.executable).resolve().parent if FROZEN else Path(__file__).resolve().parent
RESOURCE_BASE=Path(getattr(sys,'_MEIPASS',BASE))
DATA=BASE/'data'; DATA.mkdir(exist_ok=True)
DB=DATA/'mine_report.sqlite3'
app=FastAPI(title='گزارش ماهیانه معدن')
app.mount('/static',StaticFiles(directory=str(RESOURCE_BASE/'static')),name='static')
templates=Jinja2Templates(directory=str(RESOURCE_BASE/'templates'))
SESSIONS={}

def conn():
 c=sqlite3.connect(DB); c.row_factory=sqlite3.Row; c.execute('PRAGMA foreign_keys=ON'); return c

def pw_hash(p,s=None):
 s=s or secrets.token_hex(16); return s+'$'+hashlib.pbkdf2_hmac('sha256',p.encode(),bytes.fromhex(s),240000).hex()
def pw_ok(p,v):
 try:
  s,h=v.split('$',1); return hmac.compare_digest(pw_hash(p,s).split('$',1)[1],h)
 except Exception:return False

def init():
 c=conn(); c.executescript('''
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS user_permissions(user_id INTEGER PRIMARY KEY, permissions TEXT NOT NULL DEFAULT '{}', FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS daily(id INTEGER PRIMARY KEY,day TEXT UNIQUE NOT NULL,kind TEXT NOT NULL DEFAULT 'work',reason TEXT DEFAULT '',truck_count REAL DEFAULT 0,truck_weight REAL DEFAULT 24,truck2_count REAL DEFAULT 0,truck2_weight REAL DEFAULT 18,bucket_count REAL DEFAULT 0,bucket_weight REAL DEFAULT 0,production REAL DEFAULT 0,sales_tons REAL NOT NULL DEFAULT 0,electricity REAL DEFAULT 0,insured_workers INTEGER DEFAULT 0,meal_count_per_person REAL DEFAULT 0,meal_type TEXT DEFAULT '',notes TEXT DEFAULT '',work_fraction REAL NOT NULL DEFAULT 1);
 CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,day TEXT NOT NULL,name TEXT NOT NULL,tonnage REAL NOT NULL DEFAULT 0,FOREIGN KEY(day) REFERENCES daily(day) ON DELETE CASCADE);
 CREATE TABLE IF NOT EXISTS deliveries(id INTEGER PRIMARY KEY,day TEXT NOT NULL,kind TEXT NOT NULL,quantity REAL NOT NULL,unit TEXT NOT NULL DEFAULT 'تن',note TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS cadastral(id INTEGER PRIMARY KEY,month TEXT NOT NULL,kind TEXT NOT NULL,tonnage REAL NOT NULL,note TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS monthly_electricity(month TEXT PRIMARY KEY,kwh REAL NOT NULL DEFAULT 0,note TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS electricity_periods(id INTEGER PRIMARY KEY,start_day TEXT NOT NULL,end_day TEXT NOT NULL,kwh REAL NOT NULL DEFAULT 0,note TEXT DEFAULT '',CHECK(end_day>=start_day));
 CREATE TABLE IF NOT EXISTS drilling(id INTEGER PRIMARY KEY,day TEXT NOT NULL,holes TEXT NOT NULL,meters REAL NOT NULL DEFAULT 0,workers INTEGER NOT NULL DEFAULT 0,part_time REAL NOT NULL DEFAULT 0,leave_count INTEGER NOT NULL DEFAULT 0,kind TEXT NOT NULL DEFAULT 'work',reason TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY,day TEXT NOT NULL,kind TEXT NOT NULL,description TEXT DEFAULT '',sample_no TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS manager_alerts(id INTEGER PRIMARY KEY,month TEXT NOT NULL,alert_key TEXT NOT NULL,message TEXT NOT NULL,created_day TEXT NOT NULL,acknowledged INTEGER NOT NULL DEFAULT 0,acknowledged_day TEXT DEFAULT '',archived INTEGER NOT NULL DEFAULT 0,UNIQUE(month,alert_key));
 CREATE INDEX IF NOT EXISTS idx_manager_alerts_month_archived ON manager_alerts(month,archived);
 CREATE TABLE IF NOT EXISTS haulage_projects(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS haulage_trucks(id TEXT PRIMARY KEY,plate TEXT NOT NULL UNIQUE,driver TEXT DEFAULT '');
 CREATE TABLE IF NOT EXISTS haulage_services(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,truck_id TEXT NOT NULL,plate TEXT NOT NULL,driver TEXT DEFAULT '',day TEXT NOT NULL,cargo TEXT NOT NULL,weight REAL NOT NULL CHECK(weight>=0),fare REAL NOT NULL DEFAULT 0,FOREIGN KEY(project_id) REFERENCES haulage_projects(id),FOREIGN KEY(truck_id) REFERENCES haulage_trucks(id));
 CREATE INDEX IF NOT EXISTS idx_haulage_services_day ON haulage_services(day);
 CREATE INDEX IF NOT EXISTS idx_haulage_services_project ON haulage_services(project_id);
 ''')
 for k,v in [('truck_weight','24'),('truck2_weight','18'),('bucket_weight','2'),('mine_name','گزارش ماهیانه معدن'),('show_reports','0'),('show_analytics','0'),('manager_theme','dark')]: c.execute('INSERT OR IGNORE INTO settings VALUES(?,?)',(k,v))
 if not c.execute("SELECT 1 FROM settings WHERE key='truck_pair_defaults_migrated'").fetchone():
  if c.execute("SELECT value FROM settings WHERE key='truck_weight'").fetchone()[0]=='20': c.execute("UPDATE settings SET value='24' WHERE key='truck_weight'")
  c.execute("INSERT OR IGNORE INTO settings(key,value) VALUES('truck2_weight','18')")
  c.execute("INSERT INTO settings(key,value) VALUES('truck_pair_defaults_migrated','1')")
 if not c.execute('SELECT 1 FROM users').fetchone():
  user='admin'; password='1234'; c.execute('INSERT INTO users(username,password,role) VALUES(?,?,?)',(user,pw_hash(password),'manager')); (DATA/'initial_admin_credentials.txt').write_text(f'نام کاربری مدیر: {user}\\nرمز موقت: {password}\\nپس از ورود، رمز را تغییر دهید و این فایل را حذف کنید.\\n',encoding='utf-8')
 cols={x['name'] for x in c.execute('PRAGMA table_info(daily)').fetchall()}
 if 'truck2_count' not in cols: c.execute("ALTER TABLE daily ADD COLUMN truck2_count REAL NOT NULL DEFAULT 0")
 if 'truck2_weight' not in cols: c.execute("ALTER TABLE daily ADD COLUMN truck2_weight REAL NOT NULL DEFAULT 18")
 if 'meal_count_per_person' not in cols: c.execute("ALTER TABLE daily ADD COLUMN meal_count_per_person REAL NOT NULL DEFAULT 0")
 if 'meal_type' not in cols: c.execute("ALTER TABLE daily ADD COLUMN meal_type TEXT NOT NULL DEFAULT ''")
 if 'sales_tons' not in cols: c.execute("ALTER TABLE daily ADD COLUMN sales_tons REAL NOT NULL DEFAULT 0")
 if 'work_fraction' not in cols:
  c.execute("ALTER TABLE daily ADD COLUMN work_fraction REAL NOT NULL DEFAULT 1")
  c.execute("UPDATE daily SET work_fraction=0 WHERE kind='holiday'")
 if not c.execute("SELECT 1 FROM settings WHERE key='legacy_electricity_migrated'").fetchone():
  monthly_totals={}
  for old in c.execute("SELECT day,electricity FROM daily WHERE electricity>0").fetchall():
   jalali=jdatetime.date.fromgregorian(date=date.fromisoformat(old['day'])).strftime('%Y-%m')
   monthly_totals[jalali]=monthly_totals.get(jalali,0)+old['electricity']
  for jalali,total in monthly_totals.items(): c.execute('INSERT OR IGNORE INTO monthly_electricity(month,kwh) VALUES(?,?)',(jalali,total))
  c.execute("INSERT INTO settings(key,value) VALUES('legacy_electricity_migrated','1')")
 c.commit(); c.close()
init()


PERMISSION_LABELS={
 'dashboard.view':'مشاهده داشبورد','analytics.view':'مشاهده تحلیل',
 'daily.view':'مشاهده اطلاعات روزانه','daily.create':'ثبت اطلاعات روزانه','daily.edit':'ویرایش اطلاعات روزانه',
 'delivery.view':'مشاهده سوخت و آب','delivery.create':'ثبت سوخت و آب',
 'drilling.view':'مشاهده حفاری','drilling.create':'ثبت حفاری',
 'events.view':'مشاهده آزمایش و آتشباری','events.create':'ثبت آزمایش و آتشباری',
 'cadastral.view':'مشاهده کاداستر','cadastral.create':'ثبت کاداستر','cadastral.edit':'ویرایش کاداستر تا یک ماه گذشته',
 'haulage.view':'مشاهده حمل‌ونقل','haulage.service.create':'ثبت سرویس حمل','haulage.service.edit':'ویرایش سرویس حمل',
 'haulage.truck.manage':'مدیریت ماشین‌های حمل','haulage.project.manage':'مدیریت پروژه‌های حمل',
 'haulage.report.view':'مشاهده گزارش حمل','haulage.report.print':'چاپ گزارش حمل'
}
def user_permissions(uid):
 r=rows('SELECT permissions FROM user_permissions WHERE user_id=?',(uid,))
 if not r:return {k:(not k.startswith('haulage.')) for k in PERMISSION_LABELS}
 try:
  saved=json.loads(r[0]['permissions'])
  return {k:(True if k=='dashboard.view' else bool(saved.get(k,not k.startswith('haulage.')))) for k in PERMISSION_LABELS}
 except Exception:return {'cadastral.edit':True}
def has_permission(u,key):
 return u.get('role')=='manager' or bool(user_permissions(u['id']).get(key,False))

def daily_period_allowed(u,day_iso):
 jal=jdatetime.date.fromgregorian(date=date.fromisoformat(day_iso)).strftime('%Y-%m')
 if u.get('role')=='manager':return True
 return jal in {'1405-06','1405-07','1405-08','1405-09'}
def require_access(req,key):
 u=require(req)
 if not has_permission(u,key):raise HTTPException(403,'شما مجوز انجام این عملیات را ندارید')
 return u

def who(req):
 if NO_LOGIN: return {'id':0,'username':'اپراتور باسکول','role':'operator'}
 sid=req.cookies.get('mine_session'); return SESSIONS.get(sid)
def require(req,manager=False):
 u=who(req)
 if not u: raise HTTPException(401,'ابتدا وارد شوید')
 if manager and u['role']!='manager': raise HTTPException(403,'دسترسی مدیر لازم است')
 return u

def normalize_digits(value):
 value=str(value or '')
 for a,b in zip('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'): value=value.replace(a,b)
 return value.replace('/','-').strip()

def jdate(s):
 try:
  y,m,d=map(int,normalize_digits(s).split('-')); return jdatetime.date(y,m,d).togregorian().isoformat()
 except Exception: raise HTTPException(400,'تاریخ شمسی نامعتبر است؛ قالب 1405-01-01')
def jshow(s):
 try:return jdatetime.date.fromgregorian(date=date.fromisoformat(s)).strftime('%Y/%m/%d')
 except:return s

def rows(sql,args=()):
 c=conn(); r=c.execute(sql,args).fetchall(); c.close(); return r

def electricity_daily_allocations(start_day=None,end_day=None):
 # Spread each meter-period total over the actual working-day fractions in that
 # complete meter period, then keep the daily allocations (not calendar-day shares).
 sql='SELECT start_day,end_day,kwh FROM electricity_periods'
 args=()
 if start_day and end_day:
  sql+=' WHERE start_day<=? AND end_day>=?'; args=(end_day,start_day)
 elif start_day:
  sql+=' WHERE end_day>=?'; args=(start_day,)
 elif end_day:
  sql+=' WHERE start_day<=?'; args=(end_day,)
 result={}
 for period in rows(sql,args):
  ps=period['start_day']; pe=period['end_day']
  work=rows("SELECT day,kind,work_fraction FROM daily WHERE day>=? AND day<=? ORDER BY day",(ps,pe))
  weights=[(item['day'],float(item['work_fraction'] or 0)) for item in work if item['kind']!='holiday' and float(item['work_fraction'] or 0)>0]
  total=sum(weight for _,weight in weights)
  if total<=0: continue
  for day,weight in weights:
   result[day]=result.get(day,0.0)+float(period['kwh'])*weight/total
 return result
@app.get('/',response_class=HTMLResponse)
def home(req:Request):
 u=who(req)
 if not u:return RedirectResponse('/login',303)
 now=datetime.now().astimezone()
 today=jdatetime.date.fromgregorian(date=now.date()).strftime('%Y-%m-%d')
 this_month=jdatetime.date.fromgregorian(date=now.date()).strftime('%Y-%m')
 return templates.TemplateResponse('manager.html' if u['role']=='manager' else 'index.html',{'request':req,'user':u,'today':today,'this_month':this_month,'manager':u['role']=='manager','permissions':user_permissions(u['id'])})
@app.get('/manager-settings',response_class=HTMLResponse)
def manager_settings_page(req:Request):
 u=require(req,True)
 if u.get('role')!='manager': raise HTTPException(403,'دسترسی فقط برای مدیر مجاز است')
 return templates.TemplateResponse('manager-settings.html',{'request':req,'user':u,'permissions':user_permissions(u['id'])})

@app.get('/dashboard',response_class=HTMLResponse)
def dashboard_home(req:Request):
 return home(req)

@app.get('/login',response_class=HTMLResponse)
def login_page(req:Request):
  if NO_LOGIN: return RedirectResponse('/',303)
  return templates.TemplateResponse('login.html',{'request':req,'error':''})
@app.post('/login')
def login(req:Request,username:str=Form(...),password:str=Form(...)):
 r=rows('SELECT * FROM users WHERE username=? AND active=1',(username,))
 if not r or not pw_ok(password,r[0]['password']):return templates.TemplateResponse('login.html',{'request':req,'error':'نام کاربری یا رمز عبور اشتباه است'},status_code=401)
 sid=secrets.token_urlsafe(32); SESSIONS[sid]={'id':r[0]['id'],'username':r[0]['username'],'role':r[0]['role']}
 out=RedirectResponse('/',303); out.set_cookie('mine_session',sid,httponly=True,samesite='lax'); return out
@app.post('/logout')
def logout(req:Request):
 sid=req.cookies.get('mine_session'); SESSIONS.pop(sid,None); out=RedirectResponse('/login',303); out.delete_cookie('mine_session'); return out
@app.post('/daily')
def save_daily(req:Request,day:str=Form(...),original_day:str=Form(''),kind:str=Form('work'),work_fraction:float=Form(1),reason:str=Form(''),truck_count:float=Form(0),truck_weight:float=Form(24),truck2_count:float=Form(0),truck2_weight:float=Form(18),bucket_count:float=Form(0),bucket_weight:float=Form(0),production:float=Form(0),sales_tons:float=Form(0),insured_workers:int=Form(0),meal_count_per_person:float=Form(0),meal_type:str=Form(''),notes:str=Form('')):
 new_day=jdate(day)
 if not 0<=work_fraction<=1: raise HTTPException(400,'ضریب کارکرد باید بین صفر و یک باشد')
 current_j=jdatetime.date.fromgregorian(date=datetime.now().astimezone().date()).strftime('%Y-%m')
 c=conn()
 try:
  if original_day:
   require_access(req,'daily.edit')
   source_day=jdate(original_day)
   editor=require(req)
   if not daily_period_allowed(editor,source_day) or not daily_period_allowed(editor,new_day):
    raise HTTPException(403,'ویرایش گزارش فقط برای شهریور تا آذر ۱۴۰۵ مجاز است')
   if not c.execute('SELECT id FROM daily WHERE day=?',(source_day,)).fetchone():
    raise HTTPException(404,'گزارش موردنظر پیدا نشد')
   if c.execute('SELECT id FROM daily WHERE day=? AND day<>?',(new_day,source_day)).fetchone():
    raise HTTPException(409,'برای تاریخ انتخاب‌شده گزارش دیگری وجود دارد')
   if min(truck_count,truck2_count,bucket_count,truck_weight,truck2_weight,bucket_weight,production,sales_tons,insured_workers,meal_count_per_person)<0:
    raise HTTPException(400,'مقادیر منفی مجاز نیست')
   c.execute('''UPDATE daily SET day=?,kind=?,work_fraction=?,reason=?,truck_count=?,truck_weight=?,truck2_count=?,truck2_weight=?,bucket_count=?,bucket_weight=?,production=?,sales_tons=?,insured_workers=?,meal_count_per_person=?,meal_type=?,notes=? WHERE day=?''',(new_day,kind,work_fraction,reason,truck_count,truck_weight,truck2_count,truck2_weight,bucket_count,bucket_weight,production,sales_tons,insured_workers,meal_count_per_person,meal_type,notes,source_day))
  else:
   existing=c.execute('SELECT id FROM daily WHERE day=?',(new_day,)).fetchone()
   if existing:
    require_access(req,'daily.edit')
    if new_day[:7]!=current_j: raise HTTPException(403,'ویرایش گزارش فقط در ماه جاری مجاز است')
    raise HTTPException(400,'برای ویرایش گزارش، ابتدا از جدول ریز روزانه دکمه ویرایش را بزنید')
   creator=require_access(req,'daily.create')
   if not daily_period_allowed(creator,new_day):
    raise HTTPException(403,'ثبت گزارش روزانه فقط برای شهریور تا آذر ۱۴۰۵ مجاز است')
   if min(truck_count,truck2_count,bucket_count,truck_weight,truck2_weight,bucket_weight,production,sales_tons,insured_workers,meal_count_per_person)<0:
    raise HTTPException(400,'مقادیر منفی مجاز نیست')
   c.execute('''INSERT INTO daily(day,kind,work_fraction,reason,truck_count,truck_weight,truck2_count,truck2_weight,bucket_count,bucket_weight,production,sales_tons,insured_workers,meal_count_per_person,meal_type,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',(new_day,kind,work_fraction,reason,truck_count,truck_weight,truck2_count,truck2_weight,bucket_count,bucket_weight,production,sales_tons,insured_workers,meal_count_per_person,meal_type,notes))
  c.commit()
 except:
  c.rollback()
  raise
 finally:
  c.close()
 return RedirectResponse('/',303)
@app.post('/delivery')
def delivery(req:Request,day:str=Form(...),diesel_quantity:float=Form(0),water_quantity:float=Form(0),note:str=Form('')):
 require_access(req,'delivery.create')
 if diesel_quantity<0 or water_quantity<0: raise HTTPException(400,'مقدار سوخت و آب نمی‌تواند منفی باشد')
 if diesel_quantity==0 and water_quantity==0: raise HTTPException(400,'مقدار گازوئیل یا آب را وارد کنید')
 c=conn()
 try:
  for kind,quantity in (('diesel',diesel_quantity),('water',water_quantity)):
   if quantity>0: c.execute('INSERT INTO deliveries(day,kind,quantity,unit,note) VALUES(?,?,?,?,?)',(jdate(day),kind,quantity,'تن',note))
  c.commit()
 finally: c.close()
 return RedirectResponse('/',303)
@app.post('/cadastral')
def cadastral(req:Request,month:str=Form(...),material_tonnage:float|None=Form(None),waste_tonnage:float=Form(0)):
 month=normalize_digits(month)
 try:
  jy,jm=map(int,month.split('-')); jdatetime.date(jy,jm,1)
 except Exception: raise HTTPException(400,'ماه شمسی نامعتبر است')
 if (material_tonnage is not None and material_tonnage<0) or waste_tonnage<0: raise HTTPException(400,'تناژ منفی مجاز نیست')
 now=jdatetime.date.fromgregorian(date=datetime.now().astimezone().date())
 current=now.strftime('%Y-%m')
 previous=(jdatetime.date(now.year-1,12,1) if now.month==1 else jdatetime.date(now.year,now.month-1,1)).strftime('%Y-%m')
 c=conn()
 try:
  existing=c.execute('SELECT id FROM cadastral WHERE month=?',(month,)).fetchall()
  if existing:
   require_access(req,'cadastral.edit')
   if month not in (current,previous): raise HTTPException(403,'ویرایش فقط برای ماه جاری و ماه قبل مجاز است')
  else: require_access(req,'cadastral.create')
  for kind,value in ((('material',material_tonnage),) if material_tonnage is not None else ()) + (('waste',waste_tonnage),):
   found=c.execute('SELECT id FROM cadastral WHERE month=? AND kind=? ORDER BY id',(month,kind)).fetchall()
   if found:
    c.execute('UPDATE cadastral SET tonnage=? WHERE id=?',(value,found[0]['id']))
    for duplicate in found[1:]: c.execute('UPDATE cadastral SET tonnage=0 WHERE id=?',(duplicate['id'],))
   else:
    c.execute('INSERT INTO cadastral(month,kind,tonnage,note) VALUES(?,?,?,?)',(month,kind,value,''))
  c.commit()
 except:
  c.rollback()
  raise
 finally: c.close()
 return RedirectResponse('/',303)

@app.post('/electricity')
def save_monthly_electricity(req:Request,start_date:str=Form(...),end_date:str=Form(...),kwh:float=Form(...),note:str=Form('')):
 start_day=jdate(start_date); end_day=jdate(end_date)
 if end_day<start_day: raise HTTPException(400,'تاریخ پایان نباید قبل از تاریخ شروع باشد')
 if kwh<0: raise HTTPException(400,'مصرف برق منفی مجاز نیست')
 if (date.fromisoformat(end_day)-date.fromisoformat(start_day)).days>730: raise HTTPException(400,'بازه مصرف برق حداکثر دو سال است')
 c=conn()
 try:
  existing=c.execute('SELECT id FROM electricity_periods WHERE start_day=? AND end_day=?',(start_day,end_day)).fetchone()
  overlap=c.execute('SELECT id FROM electricity_periods WHERE start_day<=? AND end_day>=? AND NOT (start_day=? AND end_day=?) LIMIT 1',(end_day,start_day,start_day,end_day)).fetchone()
  if overlap: raise HTTPException(400,'این بازه با یک بازه مصرف برق ثبت‌شده دیگر هم‌پوشانی دارد؛ ابتدا بازه قبلی را اصلاح کنید')
  if existing:
   require_access(req,'cadastral.edit')
   c.execute('UPDATE electricity_periods SET kwh=?,note=? WHERE id=?',(kwh,note,existing['id']))
  else:
   require_access(req,'cadastral.create')
   c.execute('INSERT INTO electricity_periods(start_day,end_day,kwh,note) VALUES(?,?,?,?)',(start_day,end_day,kwh,note))
  c.commit()
 finally: c.close()
 return RedirectResponse('/',303)
@app.post('/drilling')
def drilling(req:Request,day:str=Form(...),holes:str=Form(...),meters:float=Form(...),workers:int=Form(...),part_time:float=Form(0),leave_count:int=Form(0),kind:str=Form('work'),reason:str=Form('')):
 require_access(req,'drilling.create'); c=conn();c.execute('INSERT INTO drilling(day,holes,meters,workers,part_time,leave_count,kind,reason) VALUES(?,?,?,?,?,?,?,?)',(jdate(day),holes,meters,workers,part_time,leave_count,kind,reason));c.commit();c.close();return RedirectResponse('/',303)
@app.post('/event')
def event(req:Request,day:str=Form(...),kind:str=Form(...),description:str=Form(''),sample_no:str=Form('')):
 require_access(req,'events.create'); c=conn();c.execute('INSERT INTO events(day,kind,description,sample_no) VALUES(?,?,?,?)',(jdate(day),kind,description,sample_no));c.commit();c.close();return RedirectResponse('/',303)
@app.post('/settings')
def settings(req:Request,truck_weight:str=Form(''),truck2_weight:str=Form(''),bucket_weight:str=Form(''),initial_stock_tons:str=Form('0'),show_reports:str=Form('off'),show_analytics:str=Form('off'),manager_theme:str=Form('dark')):
 require(req,True)
 c=conn()
 try:
  # Keep the previously saved value when a weight field is blank or omitted.
  current={x['key']:x['value'] for x in c.execute("SELECT key,value FROM settings WHERE key IN ('truck_weight','truck2_weight','bucket_weight','initial_stock_tons')")}
  truck=float(truck_weight.strip()) if truck_weight.strip() else float(current.get('truck_weight','24'))
  truck2=float(truck2_weight.strip()) if truck2_weight.strip() else float(current.get('truck2_weight','18'))
  bucket=float(bucket_weight.strip()) if bucket_weight.strip() else float(current.get('bucket_weight','2'))
  initial_stock=float(initial_stock_tons.strip()) if initial_stock_tons.strip() else float(current.get('initial_stock_tons','0'))
  if truck<0 or truck2<0 or bucket<0 or initial_stock<0:
   raise HTTPException(400,'وزن‌ها نمی‌توانند منفی باشند')
  c.executemany('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',[
   ('truck_weight',str(truck)),('truck2_weight',str(truck2)),('bucket_weight',str(bucket)),('initial_stock_tons',str(initial_stock)),
   ('show_reports','1' if show_reports=='on' else '0'),
   ('show_analytics','1' if show_analytics=='on' else '0'),
   ('manager_theme',manager_theme if manager_theme in ('dark','light') else 'dark')])
  c.commit()
 finally:
  c.close()
 if 'application/json' in req.headers.get('accept','').lower() or req.headers.get('x-requested-with')=='XMLHttpRequest':
  return JSONResponse({'ok':True,'message':'تنظیمات با موفقیت ذخیره شد.'})
 return RedirectResponse('/',303)
@app.post('/api/users/create')
def create_user_api(req:Request,username:str=Form(''),password:str=Form(''),role:str=Form('operator')):
 require(req,True)
 username=username.strip()
 if not username: raise HTTPException(400,'نام کاربری وارد نشده است؛ کاربری ایجاد نشد.')
 if len(password)<6: raise HTTPException(400,'رمز عبور باید حداقل ۶ نویسه باشد؛ کاربری ایجاد نشد.')
 if role not in ('operator','manager'): raise HTTPException(400,'نقش انتخاب‌شده معتبر نیست؛ کاربری ایجاد نشد.')
 c=conn()
 try:
  c.execute('INSERT INTO users(username,password,role) VALUES(?,?,?)',(username,pw_hash(password),role));c.commit()
  return {'ok':True,'message':'کاربر با موفقیت ایجاد شد.','username':username}
 except sqlite3.IntegrityError:
  raise HTTPException(409,'این نام کاربری قبلاً ثبت شده است؛ کاربر جدیدی ایجاد نشد.')
 finally:
  c.close()

@app.post('/users')
def add_user(req:Request,username:str=Form(...),password:str=Form(...),role:str=Form('operator')):
 require(req,True)
 if len(password)<6:raise HTTPException(400,'رمز عبور حداقل ۶ نویسه باشد')
 c=conn();
 try:c.execute('INSERT INTO users(username,password,role) VALUES(?,?,?)',(username,pw_hash(password),'manager' if role=='manager' else 'operator'));c.commit()
 except sqlite3.IntegrityError:raise HTTPException(400,'نام کاربری تکراری است')
 finally:c.close()
 return RedirectResponse('/',303)

@app.post('/api/users/{uid}/update')
async def update_user(req:Request,uid:int):
 require(req,True)
 data=await req.json()
 username=str(data.get('username','')).strip()
 password=str(data.get('password',''))
 active=1 if data.get('active',True) else 0
 if not username: raise HTTPException(400,'نام کاربری الزامی است')
 if password and len(password)<6: raise HTTPException(400,'رمز عبور حداقل ۶ نویسه باشد')
 c=conn()
 try:
  target=c.execute('SELECT id,role FROM users WHERE id=?',(uid,)).fetchone()
  if not target: raise HTTPException(404,'کاربر پیدا نشد')
  if target['role']=='manager': raise HTTPException(400,'ویرایش حساب مدیر از این بخش مجاز نیست')
  if username=='admin': raise HTTPException(400,'این نام کاربری رزرو شده است')
  if c.execute('SELECT id FROM users WHERE username=? AND id<>?',(username,uid)).fetchone():
   raise HTTPException(400,'این نام کاربری قبلاً ثبت شده است')
  if password:
   c.execute('UPDATE users SET username=?,password=?,active=? WHERE id=?',(username,pw_hash(password),active,uid))
  else:
   c.execute('UPDATE users SET username=?,active=? WHERE id=?',(username,active,uid))
  c.commit()
  return {'ok':True,'message':'اطلاعات کاربر ذخیره شد'}
 except:
  c.rollback()
  raise
 finally:
  c.close()

@app.post('/api/users/{uid}/delete')
def delete_user(req:Request,uid:int):
 require(req,True)
 c=conn()
 try:
  target=c.execute('SELECT id,username,role FROM users WHERE id=?',(uid,)).fetchone()
  if not target: raise HTTPException(404,'کاربر پیدا نشد')
  if target['role']=='manager' or target['username']=='admin':
   raise HTTPException(403,'حساب مدیر اصلی قابل حذف از این بخش نیست')
  c.execute('DELETE FROM users WHERE id=?',(uid,))
  c.commit()
  return {'ok':True,'message':'حساب کاربری حذف شد؛ اطلاعات ثبت‌شده معدن بدون تغییر باقی ماند.'}
 except:
  c.rollback()
  raise
 finally:
  c.close()

@app.get('/monthly-report',response_class=HTMLResponse)
def monthly_report(req:Request,month:str='',mode:str='month',year:int=0):
 u=require_access(req,'dashboard.view')
 if mode=='year':
  current_year=jdatetime.date.today().year
  if not year: year=current_year
  if year<1300 or year>1600: raise HTTPException(400,'سال شمسی نامعتبر است')
  first=jdatetime.date(year,1,1).togregorian().isoformat()
  next_year=jdatetime.date(year+1,1,1).togregorian().isoformat()
  daily_rows=rows('SELECT * FROM daily WHERE day>=? AND day<? ORDER BY day',(first,next_year))
  delivery_rows=rows('SELECT * FROM deliveries WHERE day>=? AND day<? ORDER BY day',(first,next_year))
  drill_rows=rows("SELECT * FROM drilling WHERE day>=? AND day<? AND kind='work'",(first,next_year))
  electricity_rows=rows('SELECT month,kwh FROM monthly_electricity WHERE month>=? AND month<=?',(f'{year:04d}-01',f'{year:04d}-12'))
  electricity_by_month={x['month']:float(x['kwh']) for x in electricity_rows}
  # Allocate period readings by actual working-day fractions, then aggregate by Jalali month.
  allocated_days=electricity_daily_allocations(first,(date.fromisoformat(next_year)-timedelta(days=1)).isoformat())
  for day,amount in allocated_days.items():
   jd=jdatetime.date.fromgregorian(date=date.fromisoformat(day))
   key=jd.strftime('%Y-%m')
   if key in electricity_by_month: electricity_by_month[key]+=amount
   elif year==jd.year: electricity_by_month[key]=amount
  delivery_by_day={}
  for item in delivery_rows:
   bucket=delivery_by_day.setdefault(item['day'],{'diesel':0.0,'water':0.0})
   if item['kind'] in bucket: bucket[item['kind']]+=float(item['quantity'])
  diesel_by_month={}; water_by_month={}
  for item in delivery_rows:
   key=jdatetime.date.fromgregorian(date=date.fromisoformat(item['day'])).strftime('%Y-%m')
   if item['kind']=='diesel': diesel_by_month[key]=diesel_by_month.get(key,0.0)+float(item['quantity'])
   elif item['kind']=='water': water_by_month[key]=water_by_month.get(key,0.0)+float(item['quantity'])
  drill_by_month={}
  for item in drill_rows:
   key=jdatetime.date.fromgregorian(date=date.fromisoformat(item['day'])).strftime('%Y-%m')
   drill_by_month[key]=drill_by_month.get(key,0.0)+float(item['meters'])
  annual_rows=[]
  opening_rows=rows('SELECT COALESCE(SUM(production-sales_tons),0) AS balance FROM daily WHERE day<?',(first,))
  initial_stock=float((rows("SELECT value FROM settings WHERE key='initial_stock_tons'") or [{'value':'0'}])[0]['value'])
  running_stock=float(opening_rows[0]['balance'] or 0)+initial_stock
  annual_totals={'days':0,'worked':0,'holidays':0,'incoming':0.0,'production':0.0,'sales':0.0,'diesel':0.0,'water':0.0,'electricity':sum(electricity_by_month.values()),'drilling_meters':sum(drill_by_month.values())}
  for jm in range(1,13):
   key=f'{year:04d}-{jm:02d}'
   month_start=jdatetime.date(year,jm,1).togregorian().isoformat()
   month_end=(jdatetime.date(year+1,1,1) if jm==12 else jdatetime.date(year,jm+1,1)).togregorian().isoformat()
   md=[x for x in daily_rows if month_start<=x['day']<month_end]
   incoming=sum(x['truck_count']*x['truck_weight']+x['truck2_count']*x['truck2_weight']+x['bucket_count']*x['bucket_weight'] for x in md if x['kind']=='work')
   production=sum(float(x['production']) for x in md)
   sales=sum(float(x['sales_tons']) for x in md)
   diesel=diesel_by_month.get(key,0.0)
   water=water_by_month.get(key,0.0)
   worked=sum(1 for x in md if x['kind']=='work')
   holidays=sum(1 for x in md if x['kind']=='holiday')
   annual_rows.append({'month':['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'][jm-1],'days':len(md),'worked':worked,'holidays':holidays,'incoming':incoming,'production':production,'sales':sales,'diesel':diesel,'water':water,'electricity':electricity_by_month.get(key,0.0),'drilling_meters':drill_by_month.get(key,0.0),'opening_stock':running_stock,'closing_stock':running_stock+production-sales})
   running_stock+=production-sales
   for field,value in [('days',len(md)),('worked',worked),('holidays',holidays),('incoming',incoming),('production',production),('sales',sales),('diesel',diesel),('water',water)]:
    annual_totals[field]+=value
  annual_totals['opening_stock']=annual_rows[0]['opening_stock']
  annual_totals['closing_stock']=running_stock
  annual_totals['haulage_services']=0
  annual_totals['haulage_trucks']=0
  annual_totals['haulage_weight']=0
  annual_totals['haulage_fare']=0
  haulage_enabled=has_permission(u,'haulage.report.view')
  if haulage_enabled:
   h=rows("SELECT COUNT(*) AS services,COUNT(DISTINCT truck_id) AS trucks,COALESCE(SUM(weight),0) AS weight,COALESCE(SUM(fare),0) AS fare FROM haulage_services WHERE day>=? AND day<?",(first,next_year))[0]
   annual_totals.update({'haulage_services':h['services'],'haulage_trucks':h['trucks'],'haulage_weight':h['weight'],'haulage_fare':h['fare']})
  return templates.TemplateResponse('monthly_report.html',{'request':req,'mode':'year','year':year,'annual_rows':annual_rows,'annual_totals':annual_totals,'user':u,'generated':jdatetime.datetime.now().strftime('%Y/%m/%d %H:%M'),'haulage_enabled':haulage_enabled})
 if mode!='month': raise HTTPException(400,'نوع گزارش نامعتبر است')
 if not month: month=jdatetime.date.today().strftime('%Y-%m')
 month=normalize_digits(month)
 try:
  jy,jm=map(int,month.split('-')); first=jdatetime.date(jy,jm,1)
  nxt=jdatetime.date(jy+1,1,1) if jm==12 else jdatetime.date(jy,jm+1,1)
 except Exception: raise HTTPException(400,'ماه شمسی نامعتبر است')
 sg=first.togregorian().isoformat(); eg=nxt.togregorian().isoformat()
 daily_rows=rows('SELECT * FROM daily WHERE day>=? AND day<? ORDER BY day',(sg,eg))
 electricity_row=rows('SELECT kwh FROM monthly_electricity WHERE month=?',(month,))
 allocated_electricity=electricity_daily_allocations(sg,(date.fromisoformat(eg)-timedelta(days=1)).isoformat())
 period_electricity=sum(value for day,value in allocated_electricity.items() if sg<=day<eg)
 delivery_rows=rows('SELECT * FROM deliveries WHERE day>=? AND day<? ORDER BY day',(sg,eg))
 deliveries={}
 for x in delivery_rows:
  z=deliveries.setdefault(x['day'],{'diesel':0.0,'water':0.0})
  if x['kind'] in z: z[x['kind']]+=x['quantity']
 report=[]
 for x in daily_rows:
  day=x['day']; inc=x['truck_count']*x['truck_weight']+x['truck2_count']*x['truck2_weight']+x['bucket_count']*x['bucket_weight']; dl=deliveries.get(day,{})
  report.append(dict(x,display_day=jshow(day),incoming=inc,electricity=0,diesel=dl.get('diesel',0),water=dl.get('water',0)))
 totals={'trucks':sum(x['truck_count']+x['truck2_count'] for x in report),'truck_tons':sum(x['truck_count']*x['truck_weight']+x['truck2_count']*x['truck2_weight'] for x in report),'buckets':sum(x['bucket_count'] for x in report),'loader_tons':sum(x['bucket_count']*x['bucket_weight'] for x in report),'incoming':sum(x['incoming'] for x in report),'production':sum(x['production'] for x in report),'sales':sum(x['sales_tons'] for x in report),'electricity':(electricity_row[0]['kwh'] if electricity_row else 0)+period_electricity,'diesel':sum(x['diesel'] for x in report),'water':sum(x['water'] for x in report),'insured':sum(x['insured_workers'] for x in report),'worked':sum(1 for x in report if x['kind']=='work'),'holidays':sum(1 for x in report if x['kind']=='holiday'),'meal':sum(x['meal_count_per_person'] for x in report),'meal_days':sum(1 for x in report if x['meal_count_per_person']>0)}
 haulage_enabled=has_permission(u,'haulage.report.view')
 haulage_totals=rows("SELECT COUNT(*) AS services,COUNT(DISTINCT truck_id) AS trucks,COALESCE(SUM(weight),0) AS weight,COALESCE(SUM(fare),0) AS fare FROM haulage_services WHERE day>=? AND day<?",(sg,eg))[0] if haulage_enabled else {'services':0,'trucks':0,'weight':0,'fare':0}
 totals.update({'haulage_services':haulage_totals['services'],'haulage_trucks':haulage_totals['trucks'],'haulage_weight':haulage_totals['weight'],'haulage_fare':haulage_totals['fare']})
 haulage_projects=rows("SELECT p.name,COUNT(s.id) AS services,COALESCE(SUM(s.weight),0) AS weight,COALESCE(SUM(s.fare),0) AS fare FROM haulage_projects p LEFT JOIN haulage_services s ON s.project_id=p.id AND s.day>=? AND s.day<? GROUP BY p.id,p.name ORDER BY p.name",(sg,eg)) if haulage_enabled else []
 drill=rows("SELECT * FROM drilling WHERE day>=? AND day<? AND kind='work'",(sg,eg))
 totals['drilling_meters']=sum(x['meters'] for x in drill)
 totals['drilling_days']=len(drill)
 opening_rows=rows('SELECT COALESCE(SUM(production-sales_tons),0) AS balance FROM daily WHERE day<?',(sg,))
 totals['opening_stock']=opening_rows[0]['balance'] if opening_rows else 0
 initial_stock=float((rows("SELECT value FROM settings WHERE key='initial_stock_tons'") or [{'value':'0'}])[0]['value'])
 totals['opening_stock']+=initial_stock
 totals['stock_difference']=totals['opening_stock']+totals['production']-totals['sales']
 return templates.TemplateResponse('monthly_report.html',{'request':req,'month':month,'rows':report,'totals':totals,'user':u,'generated':jdatetime.datetime.now().strftime('%Y/%m/%d %H:%M'),'haulage_enabled':haulage_enabled,'haulage_projects':haulage_projects})


@app.get('/api/day/{day}/edit')
def get_day_for_edit(req:Request,day:str):
 require_access(req,'daily.edit')
 try:
  gregorian_day=date.fromisoformat(day)
  day_month=jdatetime.date.fromgregorian(date=gregorian_day).strftime('%Y-%m')
 except Exception: raise HTTPException(400,'تاریخ نامعتبر است')
 editor=require(req)
 if not daily_period_allowed(editor,gregorian_day.isoformat()): raise HTTPException(403,'ویرایش اطلاعات روزانه فقط برای شهریور تا آذر ۱۴۰۵ مجاز است')
 c=conn()
 try:
  daily_row=c.execute('SELECT * FROM daily WHERE day=?',(day,)).fetchone()
  if not daily_row: raise HTTPException(404,'گزارش روز پیدا نشد')
  return {'daily':dict(daily_row,display_day=jshow(daily_row['day'])),
   'deliveries':[dict(x) for x in c.execute('SELECT * FROM deliveries WHERE day=? ORDER BY id',(day,)).fetchall()],
   'drilling':[dict(x) for x in c.execute('SELECT * FROM drilling WHERE day=? ORDER BY id',(day,)).fetchall()],
   'events':[dict(x) for x in c.execute('SELECT * FROM events WHERE day=? ORDER BY id',(day,)).fetchall()]}
 finally: c.close()

@app.post('/api/day/{day}/edit')
async def save_day_edit(req:Request,day:str):
 require_access(req,'daily.edit')
 try:
  gregorian_day=date.fromisoformat(day)
  day_month=jdatetime.date.fromgregorian(date=gregorian_day).strftime('%Y-%m')
 except Exception: raise HTTPException(400,'تاریخ نامعتبر است')
 editor=require(req)
 if not daily_period_allowed(editor,gregorian_day.isoformat()): raise HTTPException(403,'ویرایش اطلاعات روزانه فقط برای ماه جاری و ماه‌های ششم تا نهم سال جاری مجاز است')
 payload=await req.json()
 daily_data=payload.get('daily') or {}
 c=conn()
 try:
  c.execute('BEGIN IMMEDIATE')
  old=c.execute('SELECT id FROM daily WHERE day=?',(day,)).fetchone()
  if not old: raise HTTPException(404,'گزارش روز پیدا نشد')
  fields=('kind','work_fraction','reason','truck_count','truck_weight','truck2_count','truck2_weight','bucket_count','bucket_weight','production','sales_tons','insured_workers','meal_count_per_person','meal_type','notes')
  vals=[daily_data.get(k) for k in fields]
  if vals[9] is None: vals[9]=0
  if any(v is None for v in vals[2:9]): raise HTTPException(400,'فیلدهای عددی گزارش روز کامل نیستند')
  try:
   numeric=[float(daily_data.get(k,0) or 0) for k in ('truck_count','truck_weight','truck2_count','truck2_weight','bucket_count','bucket_weight','production','sales_tons','insured_workers','meal_count_per_person')]
   work_fraction_value=float(daily_data.get('work_fraction',1) or 0)
   if any(v<0 for v in numeric): raise HTTPException(400,'مقادیر منفی مجاز نیست')
   if not 0<=work_fraction_value<=1: raise HTTPException(400,'ضریب کارکرد باید بین صفر و یک باشد')
   vals[1]=work_fraction_value
  except (TypeError,ValueError): raise HTTPException(400,'مقادیر عددی نامعتبر است')
  c.execute('UPDATE daily SET kind=?,work_fraction=?,reason=?,truck_count=?,truck_weight=?,truck2_count=?,truck2_weight=?,bucket_count=?,bucket_weight=?,production=?,sales_tons=?,insured_workers=?,meal_count_per_person=?,meal_type=?,notes=? WHERE day=?',tuple(vals)+(day,))
  specs=(('deliveries','deliveries',('kind','quantity','unit','note')),('drilling','drilling',('holes','meters','workers','part_time','leave_count','kind','reason')),('events','events',('kind','description','sample_no')))
  for table,key,columns in specs:
   items=payload.get(key,[])
   if not isinstance(items,list): raise HTTPException(400,'ساختار اطلاعات '+key+' نامعتبر است')
   for item in items:
    rid=item.get('id')
    if not isinstance(rid,int): raise HTTPException(400,'شناسه رکورد نامعتبر است')
    owned=c.execute('SELECT id FROM '+table+' WHERE id=? AND day=?',(rid,day)).fetchone()
    if not owned: raise HTTPException(409,'یکی از رکوردهای روز تغییر کرده یا متعلق به این تاریخ نیست')
    if table=='deliveries':
     q=float(item.get('quantity',0))
     if q<0: raise HTTPException(400,'مقدار سوخت یا آب منفی مجاز نیست')
     values=[item.get(k,'') for k in columns]
     values[1]=q
    elif table=='drilling':
     values=[item.get(k,'') for k in columns]
     if float(item.get('meters',0))<0 or int(item.get('workers',0))<0 or float(item.get('part_time',0))<0 or int(item.get('leave_count',0))<0: raise HTTPException(400,'مقادیر حفاری منفی مجاز نیست')
    else: values=[item.get(k,'') for k in columns]
    assignments=','.join(k+'=?' for k in columns)
    c.execute('UPDATE '+table+' SET '+assignments+' WHERE id=? AND day=?',tuple(values)+(rid,day))
  c.commit()
  return {'ok':True,'message':'تمام اطلاعات این روز ذخیره شد'}
 except:
  c.rollback()
  raise
 finally: c.close()

@app.get('/api/summary')
def summary(req:Request,month:str=''):
 require_access(req,'dashboard.view')
 if not month: month=jdatetime.date.today().strftime('%Y-%m')
 month=normalize_digits(month)
 start=jdate(month+'-01'); y,m=map(int,month.split('-')); nextm=jdatetime.date(y+1,1,1) if m==12 else jdatetime.date(y,m+1,1); end=nextm.togregorian().isoformat()
 d=rows('SELECT * FROM daily WHERE day>=? AND day<? ORDER BY day',(start,end)); deliveries=rows('SELECT * FROM deliveries WHERE day>=? AND day<? ORDER BY day',(start,end)); drill=rows('SELECT * FROM drilling WHERE day>=? AND day<? ORDER BY day',(start,end)); ev=rows('SELECT * FROM events WHERE day>=? AND day<? ORDER BY day',(start,end)); cad=rows('SELECT * FROM cadastral WHERE month=? ORDER BY id DESC',(month,)); electricity=rows('SELECT * FROM monthly_electricity WHERE month=?',(month,))
 electricity_period=rows('SELECT * FROM electricity_periods WHERE start_day<? AND end_day>=? ORDER BY end_day DESC,id DESC LIMIT 1',(end,start))
 allocated_electricity=electricity_daily_allocations(start,(date.fromisoformat(end)-timedelta(days=1)).isoformat())
 period_electricity=sum(value for day,value in allocated_electricity.items() if start<=day<end)
 incoming=sum(x['truck_count']*x['truck_weight']+x['truck2_count']*x['truck2_weight']+x['bucket_count']*x['bucket_weight'] for x in d if x['kind']=='work'); production=sum(x['production'] for x in d); sales=sum(x['sales_tons'] for x in d); worked=sum(1 for x in d if x['kind']=='work');
 opening=rows('SELECT COALESCE(SUM(production-sales_tons),0) AS balance FROM daily WHERE day<?',(start,))[0]['balance']
 initial_stock=float((rows("SELECT value FROM settings WHERE key='initial_stock_tons'") or [{'value':'0'}])[0]['value'])
 opening+=initial_stock
 current_month=jdatetime.date.fromgregorian(date=datetime.now().astimezone().date()).strftime('%Y-%m')
 return {'month':month,'current_month':current_month,'days':len(d),'worked_days':worked,'holidays':sum(1 for x in d if x['kind']=='holiday'),'incoming_tons':round(incoming,3),'production_tons':round(production,3),'sales_tons':round(sales,3),'opening_stock':round(opening,3),'stock_difference':round(opening+production-sales,3),'electricity':round((electricity[0]['kwh'] if electricity else 0)+period_electricity,3),'diesel_tons':round(sum(x['quantity'] for x in deliveries if x['kind']=='diesel'),3),'water_tons':round(sum(x['quantity'] for x in deliveries if x['kind']=='water'),3),'drilling_meters':round(sum(x['meters'] for x in drill if x['kind']=='work'),2),'drilling_days':sum(1 for x in drill if x['kind']=='work'),'cadastral_waste':sum(x['tonnage'] for x in cad if x['kind']=='waste'),'cadastral_material':sum(x['tonnage'] for x in cad if x['kind']=='material'),'cadastral_mineral_total':round(sum(x['tonnage'] for x in cad if x['kind'] in ('material','waste')),3),'events':len(ev),'daily':[dict(x,display_day=jshow(x['day']),incoming=round(x['truck_count']*x['truck_weight']+x['truck2_count']*x['truck2_weight']+x['bucket_count']*x['bucket_weight'],3)) for x in d] if has_permission(who(req),'daily.view') else [],'deliveries':[dict(x,display_day=jshow(x['day'])) for x in deliveries] if has_permission(who(req),'delivery.view') else [],'drilling':[dict(x,display_day=jshow(x['day'])) for x in drill] if has_permission(who(req),'drilling.view') else [],'events_list':[dict(x,display_day=jshow(x['day'])) for x in ev] if has_permission(who(req),'events.view') else [],'cadastral':[dict(x) for x in cad] if has_permission(who(req),'cadastral.view') else [],'electricity_record':dict(electricity_period[0]) if electricity_period and has_permission(who(req),'cadastral.view') else (dict(electricity[0]) if electricity and has_permission(who(req),'cadastral.view') else None)}
@app.post('/api/manager-alerts/sync')
async def sync_manager_alerts(req:Request):
 require(req,True)
 try: payload=await req.json()
 except Exception: raise HTTPException(400,'درخواست هشدارها نامعتبر است')
 month=normalize_digits(payload.get('month',''))
 try:
  y,m=map(int,month.split('-'))
  if len(month)!=7 or not 1300<=y<=1600 or not 1<=m<=12: raise ValueError()
 except Exception: raise HTTPException(400,'ماه انتخابی معتبر نیست')
 current_month=jdatetime.date.fromgregorian(date=datetime.now().astimezone().date()).strftime('%Y-%m')
 today=jdatetime.date.fromgregorian(date=datetime.now().astimezone().date()).strftime('%Y/%m/%d')
 c=conn()
 try:
  c.execute("UPDATE manager_alerts SET archived=1 WHERE month<?",(current_month,))
  if month==current_month:
   items=payload.get('alerts',[])
   if not isinstance(items,list): raise HTTPException(400,'فهرست هشدارها نامعتبر است')
   for item in items:
    if not isinstance(item,dict): continue
    message=str(item.get('message','')).strip()[:2000]
    key=str(item.get('key') or message).strip()[:500]
    if message and key:
     c.execute('INSERT OR IGNORE INTO manager_alerts(month,alert_key,message,created_day) VALUES(?,?,?,?)',(month,key,message,today))
  c.commit()
  found=c.execute('SELECT id,message,created_day,acknowledged,acknowledged_day FROM manager_alerts WHERE month=? AND archived=0 ORDER BY id',(month,)).fetchall() if month==current_month else []
  return {'month':month,'alerts':[dict(x) for x in found]}
 except:
  c.rollback()
  raise
 finally: c.close()

@app.post('/api/manager-alerts/{alert_id}/ack')
def acknowledge_manager_alert(req:Request,alert_id:int):
 require(req,True)
 today=jdatetime.date.fromgregorian(date=datetime.now().astimezone().date()).strftime('%Y/%m/%d')
 c=conn()
 try:
  cur=c.execute("UPDATE manager_alerts SET acknowledged=1,acknowledged_day=CASE WHEN acknowledged_day='' THEN ? ELSE acknowledged_day END WHERE id=? AND archived=0",(today,alert_id))
  if cur.rowcount==0:
   exists=c.execute('SELECT acknowledged FROM manager_alerts WHERE id=?',(alert_id,)).fetchone()
   if not exists: raise HTTPException(404,'هشدار پیدا نشد')
  c.commit()
  row=c.execute('SELECT id,message,created_day,acknowledged,acknowledged_day FROM manager_alerts WHERE id=?',(alert_id,)).fetchone()
  return {'ok':True,'alert':dict(row)}
 finally: c.close()

@app.get('/api/summary-range')
def summary_range(req:Request,start_date:str='',end_date:str=''):
 require_access(req,'dashboard.view')
 sg=jdate(start_date); eg=jdate(end_date)
 if eg<sg: raise HTTPException(400,'تاریخ پایان نباید قبل از تاریخ شروع باشد')
 if (date.fromisoformat(eg)-date.fromisoformat(sg)).days>730: raise HTTPException(400,'بازه انتخابی حداکثر دو سال است')
 daily=rows('SELECT * FROM daily WHERE day>=? AND day<=? ORDER BY day',(sg,eg))
 deliveries=rows('SELECT * FROM deliveries WHERE day>=? AND day<=? ORDER BY day',(sg,eg))
 drilling_rows=rows("SELECT * FROM drilling WHERE day>=? AND day<=? AND kind='work'",(sg,eg))
 events_rows=rows('SELECT * FROM events WHERE day>=? AND day<=?',(sg,eg))
 incoming=sum(x['truck_count']*x['truck_weight']+x['truck2_count']*x['truck2_weight']+x['bucket_count']*x['bucket_weight'] for x in daily if x['kind']=='work')
 production=sum(x['production'] for x in daily); sales=sum(x['sales_tons'] for x in daily)
 opening=rows('SELECT COALESCE(SUM(production-sales_tons),0) AS balance FROM daily WHERE day<?',(sg,))[0]['balance']
 initial_stock=float((rows("SELECT value FROM settings WHERE key='initial_stock_tons'") or [{'value':'0'}])[0]['value'])
 opening+=initial_stock
 months=set()
 cur=jdatetime.date.fromgregorian(date=date.fromisoformat(sg)).replace(day=1)
 last=jdatetime.date.fromgregorian(date=date.fromisoformat(eg)).replace(day=1)
 while cur<=last:
  months.add(cur.strftime('%Y-%m'))
  cur=jdatetime.date(cur.year+1,1,1) if cur.month==12 else jdatetime.date(cur.year,cur.month+1,1)
 placeholders=','.join('?' for _ in months)
 month_values=tuple(sorted(months))
 cad=rows('SELECT * FROM cadastral WHERE month IN ('+placeholders+')',month_values) if month_values else []
 electricity=rows('SELECT COALESCE(SUM(kwh),0) AS total FROM monthly_electricity WHERE month IN ('+placeholders+')',month_values)[0]['total'] if month_values else 0
 haulage=rows('SELECT COUNT(*) AS services,COUNT(DISTINCT truck_id) AS trucks,COALESCE(SUM(weight),0) AS weight,COALESCE(SUM(fare),0) AS fare FROM haulage_services WHERE day>=? AND day<=?',(sg,eg))[0]
 return {'period':start_date+' تا '+end_date,'days':len(daily),'worked_days':sum(1 for x in daily if x['kind']=='work'),'holidays':sum(1 for x in daily if x['kind']=='holiday'),'incoming_tons':round(incoming,3),'production_tons':round(production,3),'sales_tons':round(sales,3),'opening_stock':round(opening,3),'stock_difference':round(opening+production-sales,3),'electricity':round(electricity,3),'diesel_tons':round(sum(x['quantity'] for x in deliveries if x['kind']=='diesel'),3),'water_tons':round(sum(x['quantity'] for x in deliveries if x['kind']=='water'),3),'drilling_meters':round(sum(x['meters'] for x in drilling_rows),2),'drilling_days':len(drilling_rows),'cadastral_waste':sum(x['tonnage'] for x in cad if x['kind']=='waste'),'cadastral_material':sum(x['tonnage'] for x in cad if x['kind']=='material'),'events':len(events_rows),'haulage_services':haulage['services'],'haulage_trucks':haulage['trucks'],'haulage_weight':round(haulage['weight'],3),'haulage_fare':round(haulage['fare'],2),'daily':[dict(x,display_day=jshow(x['day']),incoming=round(x['truck_count']*x['truck_weight']+x['truck2_count']*x['truck2_weight']+x['bucket_count']*x['bucket_weight'],3)) for x in daily] if has_permission(who(req),'daily.view') else []}
 
@app.get('/api/available-months')
def available_months(req:Request):
 require(req)
 c=conn()
 try:
  found=set()
  current=jdatetime.date.fromgregorian(date=datetime.now().astimezone().date()).strftime('%Y-%m')
  found.add(current)
  for table in ('daily','deliveries','drilling','events','haulage_services'):
   try: values=c.execute(f"SELECT DISTINCT day FROM {table} WHERE day IS NOT NULL AND day<>''").fetchall()
   except sqlite3.OperationalError: values=[]
   for row in values:
    try: found.add(jdatetime.date.fromgregorian(date=date.fromisoformat(str(row['day'])[:10])).strftime('%Y-%m'))
    except Exception: pass
  for table,column in (('cadastral','month'),('monthly_electricity','month')):
   try: values=c.execute(f"SELECT DISTINCT {column} AS month FROM {table} WHERE {column} IS NOT NULL AND {column}<>''").fetchall()
   except sqlite3.OperationalError: values=[]
   for row in values:
    value=str(row['month'])[:7]
    try:
     y,m=map(int,value.split('-'))
     if 1300<=y<=1600 and 1<=m<=12 and value<=current: found.add(value)
    except Exception: pass
  available=sorted((value for value in found if value<=current),reverse=True)
  return {'current_month':current,'months':available}
 finally: c.close()

@app.get('/api/clock')
def server_clock(req:Request):
 require(req)
 now=datetime.now().astimezone()
 jalali=jdatetime.datetime.fromgregorian(datetime=now.replace(tzinfo=None)).strftime('%Y/%m/%d')
 return {'date':jalali,'time':now.strftime('%H:%M:%S'),'datetime':jalali+' '+now.strftime('%H:%M:%S'),'timezone':str(now.tzinfo)}

@app.get('/api/settings')
def get_settings(req:Request):
 require(req);return {x['key']:x['value'] for x in rows('SELECT * FROM settings')}
@app.get('/api/users')
def get_users(req:Request):
 require(req,True);return [dict(x,password='',permissions=user_permissions(x['id'])) for x in rows('SELECT id,username,role,active FROM users')]
@app.post('/users/{uid}/toggle')
def toggle_user(req:Request,uid:int):
 require(req,True);c=conn();c.execute('UPDATE users SET active=1-active WHERE id=? AND username<>\'admin\'',(uid,));c.commit();c.close();return RedirectResponse('/',303)


@app.get('/api/analytics')
def analytics(req:Request,mode:str='daily',month:str='',year:int=1405,start_date:str='',end_date:str=''):
 require_access(req,'analytics.view')
 if mode not in ('daily','monthly','range'): raise HTTPException(400,'نوع تحلیل نامعتبر است')
 if mode=='range':
  sg=jdate(start_date); eg=jdate(end_date)
  if eg<sg: raise HTTPException(400,'تاریخ پایان نباید قبل از تاریخ شروع باشد')
  if (date.fromisoformat(eg)-date.fromisoformat(sg)).days>730: raise HTTPException(400,'بازه انتخابی حداکثر دو سال است')
  ds=rows('SELECT * FROM daily WHERE day>=? AND day<=? ORDER BY day',(sg,eg))
  allocated_electricity=electricity_daily_allocations(sg,eg)
  legacy_rows=rows("SELECT month,kwh FROM monthly_electricity WHERE month>=? AND month<=?",(jdatetime.date.fromgregorian(date=date.fromisoformat(sg)).strftime('%Y-%m'),jdatetime.date.fromgregorian(date=date.fromisoformat(eg)).strftime('%Y-%m')))
  legacy_electricity=[]
  for item in legacy_rows:
   try:
    ly,lmth=map(int,item['month'].split('-'))
    month_start=jdatetime.date(ly,lmth,1).togregorian()
    next_month=jdatetime.date(ly+1,1,1) if lmth==12 else jdatetime.date(ly,lmth+1,1)
    month_end=next_month.togregorian()-timedelta(days=1)
    if date.fromisoformat(sg)<=month_start and month_end<=date.fromisoformat(eg): legacy_electricity.append(item)
   except Exception: pass
  ls=rows('SELECT day,kind,quantity FROM deliveries WHERE day>=? AND day<=? ORDER BY day',(sg,eg))
  dm={x['day']:x for x in ds}; lm={}
  for x in ls:
   z=lm.setdefault(x['day'],{'diesel':None,'water':None})
   if x['kind'] in z:z[x['kind']]=(z[x['kind']] or 0)+x['quantity']
  points=[]; cur=date.fromisoformat(sg); last=date.fromisoformat(eg)
  while cur<=last:
   k=cur.isoformat(); d=dm.get(k); l=lm.get(k,{})
   points.append({'label':jshow(k),'production':round(d['production'],3) if d else None,'sales':round(d['sales_tons'],3) if d else None,'incoming':round(d['truck_count']*d['truck_weight']+d['truck2_count']*d['truck2_weight']+d['bucket_count']*d['bucket_weight'],3) if d else None,'diesel':round(l['diesel'],3) if l.get('diesel') is not None else None,'water':round(l['water'],3) if l.get('water') is not None else None,'electricity':round(allocated_electricity[k],3) if k in allocated_electricity else None})
   cur+=timedelta(days=1)
  return {'mode':mode,'period':start_date+' تا '+end_date,'points':points}
 if mode=='daily':
  if not month: month=jdatetime.date.today().strftime('%Y-%m')
  month=normalize_digits(month)
  try:
   jy,jm=map(int,month.split('-'))
   start=jdatetime.date(jy,jm,1)
   nxt=jdatetime.date(jy+1,1,1) if jm==12 else jdatetime.date(jy,jm+1,1)
  except Exception: raise HTTPException(400,'ماه شمسی نامعتبر است')
  start_g=start.togregorian().isoformat(); end_g=nxt.togregorian().isoformat()
  ds=rows('SELECT * FROM daily WHERE day>=? AND day<? ORDER BY day',(start_g,end_g)); monthly_electricity={x['month']:x['kwh'] for x in rows('SELECT month,kwh FROM monthly_electricity WHERE month>=? AND month<?',(f'{jy}-{jm:02d}',f'{jy}-{jm+1:02d}' if jm<12 else f'{jy+1}-01'))}
  allocated_electricity=electricity_daily_allocations(start_g,(date.fromisoformat(end_g)-timedelta(days=1)).isoformat())
  ls=rows('SELECT day,kind,quantity FROM deliveries WHERE day>=? AND day<? ORDER BY day',(start_g,end_g))
  dm={x['day']:x for x in ds}; lm={}
  for x in ls:
   z=lm.setdefault(x['day'],{'diesel':None,'water':None})
   if x['kind'] in z:z[x['kind']]=(z[x['kind']] or 0)+x['quantity']
  points=[]; cur=start.togregorian(); last=nxt.togregorian()-timedelta(days=1)
  while cur<=last:
   k=cur.isoformat(); d=dm.get(k); l=lm.get(k,{})
   points.append({'label':jshow(k),'production':round(d['production'],3) if d else None,'sales':round(d['sales_tons'],3) if d else None,'incoming':round(d['truck_count']*d['truck_weight']+d['truck2_count']*d['truck2_weight']+d['bucket_count']*d['bucket_weight'],3) if d else None,'diesel':round(l['diesel'],3) if l.get('diesel') is not None else None,'water':round(l['water'],3) if l.get('water') is not None else None,'electricity':round(allocated_electricity[k],3) if k in allocated_electricity else None})
   cur+=timedelta(days=1)
  return {'mode':mode,'period':month,'points':points}
 try: year=int(normalize_digits(year)); start=jdatetime.date(year,1,1); end=jdatetime.date(year+1,1,1)
 except Exception: raise HTTPException(400,'سال شمسی نامعتبر است')
 sg=start.togregorian().isoformat(); eg=end.togregorian().isoformat()
 ds=rows('SELECT * FROM daily WHERE day>=? AND day<? ORDER BY day',(sg,eg)); electricity_rows=rows('SELECT month,kwh FROM monthly_electricity WHERE month>=? AND month<?',(f'{year}-01',f'{year+1}-01'))
 allocated_electricity=electricity_daily_allocations(sg,(date.fromisoformat(eg)-timedelta(days=1)).isoformat())
 ls=rows('SELECT day,kind,quantity FROM deliveries WHERE day>=? AND day<? ORDER BY day',(sg,eg))
 buckets={}
 for i in range(1,13):
  key=f'{year}-{i:02d}'; buckets[key]={'label':f'{i:02d}','production':0.0,'sales':0.0,'incoming':0.0,'water':0.0,'electricity':0.0,'has_daily':False,'has_electricity':False,'has_diesel':False,'has_water':False}
 for d in ds:
  jd=jdatetime.date.fromgregorian(date=date.fromisoformat(d['day'])); b=buckets[f'{jd.year}-{jd.month:02d}']
  b['has_daily']=True;b['production']+=d['production'];b['sales']+=d['sales_tons'];b['incoming']+=d['truck_count']*d['truck_weight']+d['truck2_count']*d['truck2_weight']+d['bucket_count']*d['bucket_weight']
 for e in electricity_rows:
  b=buckets[e['month']]; b['electricity']=e['kwh']; b['has_electricity']=True
 for day,amount in allocated_electricity.items():
  jd=jdatetime.date.fromgregorian(date=date.fromisoformat(day))
  key=f'{jd.year}-{jd.month:02d}'
  if key in buckets: buckets[key]['electricity']+=amount; buckets[key]['has_electricity']=True
 for x in ls:
  jd=jdatetime.date.fromgregorian(date=date.fromisoformat(x['day'])); b=buckets[f'{jd.year}-{jd.month:02d}']
  if x['kind']=='diesel':b['diesel']+=x['quantity'];b['has_diesel']=True
  if x['kind']=='water':b['water']+=x['quantity'];b['has_water']=True
 points=[]
 for b in buckets.values():
  points.append({'label':b['label'],'production':round(b['production'],3) if b['has_daily'] else None,'sales':round(b['sales'],3) if b['has_daily'] else None,'incoming':round(b['incoming'],3) if b['has_daily'] else None,'electricity':round(b['electricity'],3) if b['has_electricity'] else None,'diesel':round(b['diesel'],3) if b['has_diesel'] else None,'water':round(b['water'],3) if b['has_water'] else None})
 return {'mode':mode,'period':str(year),'points':points}

@app.post('/users/{uid}/permissions')
async def set_user_permissions(req:Request,uid:int):
 require(req,True)
 data=await req.json()
 if not isinstance(data,dict): raise HTTPException(400,'ساختار مجوزها نامعتبر است')
 c=conn()
 try:
  target=c.execute('SELECT role FROM users WHERE id=?',(uid,)).fetchone()
  if not target: raise HTTPException(404,'کاربر پیدا نشد')
  if target['role']=='manager': raise HTTPException(400,'سطح دسترسی مدیر قابل تغییر نیست')
  existing=c.execute('SELECT permissions FROM user_permissions WHERE user_id=?',(uid,)).fetchone()
  try: allowed=json.loads(existing['permissions']) if existing else {}
  except Exception: allowed={}
  if not isinstance(allowed,dict): allowed={}
  # Merge submitted keys only; omitted permissions retain their current/default state.
  for key in PERMISSION_LABELS:
   if key in data: allowed[key]=bool(data[key])
   elif key not in allowed: allowed[key]=not key.startswith('haulage.')
  c.execute('INSERT INTO user_permissions(user_id,permissions) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET permissions=excluded.permissions',(uid,json.dumps(allowed,ensure_ascii=False)))
  c.commit()
 finally:
  c.close()
 return {'ok':True,'permissions':allowed}


# --- Integrated haulage module (protected by the mine application's session) ---
def init_haulage():
    c = conn()
    try:
        c.executescript("""
        CREATE TABLE IF NOT EXISTS haulage_projects(id TEXT PRIMARY KEY,name TEXT NOT NULL UNIQUE);
        CREATE TABLE IF NOT EXISTS haulage_trucks(id TEXT PRIMARY KEY,plate TEXT NOT NULL UNIQUE,driver TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS haulage_services(id TEXT PRIMARY KEY,project_id TEXT NOT NULL,truck_id TEXT NOT NULL,plate TEXT NOT NULL,driver TEXT DEFAULT '',day TEXT NOT NULL,cargo TEXT NOT NULL,weight REAL NOT NULL CHECK(weight>=0),fare REAL NOT NULL DEFAULT 0,FOREIGN KEY(project_id) REFERENCES haulage_projects(id),FOREIGN KEY(truck_id) REFERENCES haulage_trucks(id));
        CREATE INDEX IF NOT EXISTS idx_haulage_services_day ON haulage_services(day);
        CREATE INDEX IF NOT EXISTS idx_haulage_services_project ON haulage_services(project_id);
        """)
        legacy_candidates = [BASE.parent / 'transit' / 'data' / 'haulage.sqlite3', DATA / 'haulage.sqlite3', BASE.parent / 'upgraded-adventure' / 'data' / 'haulage.sqlite3']
        legacy = next((p for p in legacy_candidates if p.exists()), None)
        if legacy and not c.execute("SELECT 1 FROM settings WHERE key='haulage_legacy_migrated'").fetchone():
            old = None
            try:
                old = sqlite3.connect(legacy)
                row = old.execute("SELECT payload FROM app_state WHERE id=1").fetchone()
                payload = json.loads(row[0]) if row else {}
                for p in payload.get('projects', []):
                    if p.get('id') and str(p.get('name', '')).strip():
                        c.execute("INSERT OR IGNORE INTO haulage_projects(id,name) VALUES(?,?)", (str(p['id']), str(p['name']).strip()))
                for t in payload.get('trucks', []):
                    if t.get('id') and str(t.get('plate', '')).strip():
                        c.execute("INSERT OR IGNORE INTO haulage_trucks(id,plate,driver) VALUES(?,?,?)", (str(t['id']), str(t['plate']).strip(), str(t.get('driver', ''))))
                for s in payload.get('services', []):
                    pid, tid = str(s.get('projectId', '')), str(s.get('truckId', ''))
                    if not s.get('id') or not c.execute("SELECT 1 FROM haulage_projects WHERE id=?", (pid,)).fetchone() or not c.execute("SELECT 1 FROM haulage_trucks WHERE id=?", (tid,)).fetchone():
                        continue
                    try:
                        day = jdate(normalize_digits(s.get('date', '')))
                    except Exception:
                        # Keep the original text for legacy rows with a missing/invalid date;
                        # the row remains visible for manual reconciliation but is not month-counted.
                        day = normalize_digits(s.get('date', '')).strip()
                    # Older records did not store numeric weight. Preserve them with 0 (unknown);
                    # all newly submitted services are validated as strictly greater than zero.
                    weight = max(0.0, float(s.get('weight') or 0))
                    c.execute("INSERT OR IGNORE INTO haulage_services(id,project_id,truck_id,plate,driver,day,cargo,weight,fare) VALUES(?,?,?,?,?,?,?,?,?)",
                              (str(s['id']), pid, tid, str(s.get('plate', '')), str(s.get('driver', '')), day,
                               str(s.get('cargo', '')), weight, max(0.0, float(s.get('fare') or 0))))
                c.execute("INSERT INTO settings(key,value) VALUES('haulage_legacy_migrated','1')")
            except Exception as exc:
                c.execute("INSERT OR REPLACE INTO settings(key,value) VALUES('haulage_migration_error',?)", (str(exc)[:500],))
            finally:
                if old:
                    old.close()
        # Existing haulage fares were stored in toman. Convert them once to rial;
        # the marker prevents multiplying values again on later server restarts.
        if not c.execute("SELECT 1 FROM settings WHERE key='haulage_fare_rial_migrated'").fetchone():
            c.execute('UPDATE haulage_services SET fare=ROUND(fare*10, 0)')
            c.execute("INSERT INTO settings(key,value) VALUES('haulage_fare_rial_migrated','1')")
        c.commit()
    finally:
        c.close()


init_haulage()


@app.get('/haulage', response_class=HTMLResponse)
def haulage_page(req: Request):
    u = require_access(req, 'haulage.view')
    today = jdatetime.date.fromgregorian(date=datetime.now().astimezone().date()).strftime('%Y/%m/%d')
    return templates.TemplateResponse('haulage.html', {'request': req, 'user': u, 'today': today, 'can_report': has_permission(u, 'haulage.report.view'), 'can_print': has_permission(u, 'haulage.report.print'), 'can_service': has_permission(u, 'haulage.service.create'), 'can_edit_service': has_permission(u, 'haulage.service.edit'), 'can_truck': has_permission(u, 'haulage.truck.manage'), 'can_project': has_permission(u, 'haulage.project.manage')})


@app.get('/api/haulage/data')
def get_haulage_data(req: Request):
    require_access(req, 'haulage.view')
    c = conn()
    try:
        projects = [dict(x) for x in c.execute("SELECT id,name FROM haulage_projects ORDER BY name")]
        trucks = [dict(x) for x in c.execute("SELECT id,plate,driver FROM haulage_trucks ORDER BY plate")]
        services = []
        for x in c.execute("SELECT * FROM haulage_services ORDER BY day,id"):
            services.append({'id': x['id'], 'projectId': x['project_id'], 'truckId': x['truck_id'],
                             'plate': x['plate'], 'driver': x['driver'], 'date': jshow(x['day']),
                             'cargo': x['cargo'], 'weight': x['weight'], 'fare': x['fare']})
        return {'projects': projects, 'trucks': trucks, 'services': services}
    finally:
        c.close()


@app.put('/api/haulage/data')
async def save_haulage_data(req: Request):
    u = require_access(req, 'haulage.view')
    data = await req.json()
    if not isinstance(data, dict):
        raise HTTPException(400, 'ساختار اطلاعات حمل نامعتبر است')
    c = conn()
    try:
        c.execute('BEGIN IMMEDIATE')
        if has_permission(u, 'haulage.project.manage'):
            for p in data.get('projects', []):
                if not p.get('id') or not str(p.get('name', '')).strip():
                    raise HTTPException(400, 'نام پروژه حمل الزامی است')
                c.execute("INSERT INTO haulage_projects(id,name) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name",
                          (str(p['id']), str(p['name']).strip()))
        if has_permission(u, 'haulage.truck.manage'):
            for t in data.get('trucks', []):
                if not t.get('id') or not str(t.get('plate', '')).strip():
                    raise HTTPException(400, 'پلاک ماشین الزامی است')
                c.execute("INSERT INTO haulage_trucks(id,plate,driver) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET plate=excluded.plate,driver=excluded.driver",
                          (str(t['id']), str(t['plate']).strip(), str(t.get('driver', '')).strip()))
        for s in data.get('services', []):
            if not s.get('id'):
                raise HTTPException(400, 'شناسه سرویس الزامی است')
            exists = c.execute("SELECT 1 FROM haulage_services WHERE id=?", (str(s['id']),)).fetchone()
            if exists and not has_permission(u, 'haulage.service.edit'):
                continue
            if not exists and not has_permission(u, 'haulage.service.create'):
                continue
            weight = float(s.get('weight') or 0)
            fare = float(s.get('fare') or 0)
            if weight <= 0 or fare < 0 or not str(s.get('cargo', '')).strip():
                raise HTTPException(400, 'مشخصات بار الزامی است؛ وزن باید بیشتر از صفر و کرایه نامنفی باشد')
            pid, tid = str(s.get('projectId', '')), str(s.get('truckId', ''))
            if not c.execute("SELECT 1 FROM haulage_projects WHERE id=?", (pid,)).fetchone() or not c.execute("SELECT 1 FROM haulage_trucks WHERE id=?", (tid,)).fetchone():
                raise HTTPException(400, 'پروژه یا ماشین انتخاب‌شده معتبر نیست')
            day = jdate(str(s.get('date', '')))
            c.execute("""INSERT INTO haulage_services(id,project_id,truck_id,plate,driver,day,cargo,weight,fare)
                         VALUES(?,?,?,?,?,?,?,?,?)
                         ON CONFLICT(id) DO UPDATE SET project_id=excluded.project_id,truck_id=excluded.truck_id,
                         plate=excluded.plate,driver=excluded.driver,day=excluded.day,cargo=excluded.cargo,
                         weight=excluded.weight,fare=excluded.fare""",
                      (str(s['id']), pid, tid, str(s.get('plate', '')), str(s.get('driver', '')),
                       day, str(s.get('cargo', '')).strip(), weight, fare))
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()
    return get_haulage_data(req)


@app.delete('/api/haulage/{kind}/{item_id}')
def delete_haulage_item(req: Request, kind: str, item_id: str):
    u = require_access(req, 'haulage.view')
    permissions = {
        'project': 'haulage.project.manage',
        'truck': 'haulage.truck.manage',
        'service': 'haulage.service.edit',
    }
    if kind not in permissions:
        raise HTTPException(400, 'نوع مورد برای حذف نامعتبر است')
    if not has_permission(u, permissions[kind]):
        raise HTTPException(403, 'برای حذف این مورد دسترسی ندارید')
    tables = {'project': ('haulage_projects', 'id'), 'truck': ('haulage_trucks', 'id'), 'service': ('haulage_services', 'id')}
    table, key = tables[kind]
    c = conn()
    try:
        row = c.execute(f'SELECT 1 FROM {table} WHERE {key}=?', (item_id,)).fetchone()
        if not row:
            raise HTTPException(404, 'مورد موردنظر پیدا نشد')
        if kind == 'project' and c.execute('SELECT 1 FROM haulage_services WHERE project_id=? LIMIT 1', (item_id,)).fetchone():
            raise HTTPException(409, 'این پروژه سرویس ثبت‌شده دارد؛ ابتدا سرویس‌های مرتبط را حذف یا منتقل کنید')
        if kind == 'truck' and c.execute('SELECT 1 FROM haulage_services WHERE truck_id=? LIMIT 1', (item_id,)).fetchone():
            raise HTTPException(409, 'برای این ماشین سرویس ثبت شده؛ ابتدا سرویس‌های مرتبط را حذف یا ویرایش کنید')
        c.execute(f'DELETE FROM {table} WHERE {key}=?', (item_id,))
        c.commit()
    except Exception:
        c.rollback()
        raise
    finally:
        c.close()
    return {'ok': True, 'message': 'مورد با موفقیت حذف شد'}


@app.get('/api/haulage/summary')
def haulage_summary(req: Request, month: str = ''):
    require_access(req, 'haulage.report.view')
    month = normalize_digits(month or jdatetime.date.today().strftime('%Y-%m'))
    try:
        y, m = map(int, month.split('-'))
        start = jdatetime.date(y, m, 1).togregorian().isoformat()
        nxt = jdatetime.date(y + 1, 1, 1) if m == 12 else jdatetime.date(y, m + 1, 1)
        end = nxt.togregorian().isoformat()
    except Exception:
        raise HTTPException(400, 'ماه شمسی نامعتبر است')
    c = conn()
    try:
        r = c.execute("SELECT COUNT(*) services,COUNT(DISTINCT truck_id) trucks,COALESCE(SUM(weight),0) weight,COALESCE(SUM(fare),0) fare FROM haulage_services WHERE day>=? AND day<?", (start, end)).fetchone()
        projects = [dict(x) for x in c.execute("SELECT p.name,COUNT(s.id) services,COALESCE(SUM(s.fare),0) fare FROM haulage_projects p LEFT JOIN haulage_services s ON s.project_id=p.id AND s.day>=? AND s.day<? GROUP BY p.id,p.name ORDER BY p.name", (start, end))]
        return {'month': month, 'services': r['services'], 'trucks': r['trucks'], 'weight': r['weight'], 'fare': r['fare'], 'projects': projects}
    finally:
        c.close()


if __name__ == '__main__':
    import uvicorn
    uvicorn.run(app, host='0.0.0.0', port=int(os.environ.get('MINE_REPORT_PORT', '8090')), reload=False)

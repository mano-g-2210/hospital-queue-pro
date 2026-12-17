/* Hospital Queue Pro — Final (ANBU)
   Run: node server.js  ->  http://localhost:3000
   Needs Node.js 22.13+ (built-in SQLite). No npm install. */
const _emit = process.emitWarning;
process.emitWarning = (w, ...a) => (String(w).includes("SQLite") ? undefined : _emit.call(process, w, ...a));
let DatabaseSync;
try { ({ DatabaseSync } = require("node:sqlite")); }
catch (e) { console.error("\n[!] Node.js too old. Install latest LTS from https://nodejs.org then run: node server.js\n"); process.exit(1); }
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const PORT = process.env.PORT || 3000;
const PUB = path.join(__dirname, "public");
const db = new DatabaseSync(path.join(__dirname, "hospital.db"));
db.exec(`
PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT,username TEXT UNIQUE NOT NULL,pass TEXT NOT NULL,role TEXT NOT NULL DEFAULT 'reception',must_change INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS branches(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,address TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS doctors(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,department TEXT NOT NULL,specialization TEXT NOT NULL DEFAULT '',room TEXT NOT NULL DEFAULT '',prefix TEXT NOT NULL DEFAULT 'A',branch_id INTEGER NOT NULL DEFAULT 1,active INTEGER NOT NULL DEFAULT 1,mode TEXT NOT NULL DEFAULT 'auto',manual_status TEXT NOT NULL DEFAULT 'Not arrived yet',arrival TEXT NOT NULL DEFAULT '09:00',lunch_from TEXT NOT NULL DEFAULT '13:00',lunch_to TEXT NOT NULL DEFAULT '14:00',till TEXT NOT NULL DEFAULT '17:00',avg_minutes INTEGER NOT NULL DEFAULT 10,notice TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS tokens(id INTEGER PRIMARY KEY AUTOINCREMENT,doctor_id INTEGER NOT NULL REFERENCES doctors(id),day TEXT NOT NULL,number INTEGER NOT NULL,label TEXT NOT NULL,name TEXT NOT NULL,age INTEGER,phone TEXT NOT NULL DEFAULT '',priority INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'waiting',created_at INTEGER NOT NULL,called_at INTEGER,done_at INTEGER,UNIQUE(doctor_id,day,number));
CREATE TABLE IF NOT EXISTS appointments(id INTEGER PRIMARY KEY AUTOINCREMENT,doctor_id INTEGER NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL DEFAULT '',day TEXT NOT NULL,time TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'booked',created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS counters(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,day TEXT NOT NULL,number INTEGER NOT NULL,label TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'waiting',created_at INTEGER NOT NULL,called_at INTEGER,done_at INTEGER,UNIQUE(kind,day,number));
CREATE TABLE IF NOT EXISTS leaves(id INTEGER PRIMARY KEY AUTOINCREMENT,doctor_id INTEGER NOT NULL,day TEXT NOT NULL,reason TEXT NOT NULL DEFAULT '',UNIQUE(doctor_id,day));
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT,at INTEGER NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_tokens ON tokens(doctor_id,day,status);
`);
const pad=n=>String(n).padStart(2,"0");
const dayOf=d=>`${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const today=()=>dayOf(new Date());
const nowHM=()=>{const d=new Date();return pad(d.getHours())+":"+pad(d.getMinutes());};
const str=(v,m)=>String(v??"").trim().slice(0,m);
const timeOk=v=>v===""||/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
function hash(pw){const s=crypto.randomBytes(16).toString("hex");return s+":"+crypto.scryptSync(pw,s,64).toString("hex");}
function verify(pw,stored){try{const[s,h]=stored.split(":");const a=Buffer.from(h,"hex"),b=crypto.scryptSync(pw,s,64);return a.length===b.length&&crypto.timingSafeEqual(a,b);}catch(e){return false;}}
function tx(fn){db.exec("BEGIN IMMEDIATE");try{const r=fn();db.exec("COMMIT");return r;}catch(e){db.exec("ROLLBACK");throw e;}}
function audit(actor,action){try{db.prepare("INSERT INTO audit(at,actor,action) VALUES(?,?,?)").run(Date.now(),actor,action);}catch(e){}}

/* seed: branches, staff accounts, doctors, settings */
if(!db.prepare("SELECT 1 AS x FROM branches").get())
  db.prepare("INSERT INTO branches(name,address) VALUES(?,?)").run("Main Branch","Hospital Campus");
const STAFF=[["admin","Admin@123","admin"],["reception","Reception@123","reception"],["pharmacy","Pharmacy@123","pharmacy"],["lab","Lab@123","lab"]];
for(const[u,p,r]of STAFF)
  if(!db.prepare("SELECT 1 AS x FROM users WHERE username=?").get(u))
    db.prepare("INSERT INTO users(username,pass,role,must_change) VALUES(?,?,?,1)").run(u,hash(p),r);
if(!db.prepare("SELECT 1 AS x FROM doctors").get()){
  const ins=db.prepare("INSERT INTO doctors(name,department,specialization,room,prefix,avg_minutes) VALUES(?,?,?,?,?,?)");
  ins.run("Dr. Ravi Kumar","General Medicine","Physician","Room 101","G",10);
  ins.run("Dr. Priya Sharma","Paediatrics","Child Specialist","Room 102","P",12);
  ins.run("Dr. Arjun Menon","Orthopaedics","Bone & Joint","Room 103","O",15);
  ins.run("Dr. Divya Nair","Gynaecology","Women's Health","Room 104","W",12);
}
const DEFAULTS={hospital_name:"City Care Hospital",tagline:"Your health, our priority",phone:"0422-1234567",privacy:"1",voice_lang:"ta-IN"};
for(const[k,v]of Object.entries(DEFAULTS))db.prepare("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)").run(k,v);
const getSettings=()=>{const o={};for(const r of db.prepare("SELECT key,value FROM settings").all())o[r.key]=r.value;return o;};

/* demo data: login panna udane reception list full-a theriyum.
   Fictional sample patients only — real use-ku Admin-la delete/change pannunga.
   Runs once (demo_seeded flag), existing database-layum work aagum. */
(function seedDemo(){
  if(getSettings().demo_seeded==="1")return;
  const extraDoctors=[
    ["Dr. Karthik Raj","Cardiology","Heart Specialist","Room 105","C",15],
    ["Dr. Sneha Iyer","Dermatology","Skin Specialist","Room 106","D",10],
    ["Dr. Vijay Anand","ENT","Ear Nose Throat","Room 107","E",10],
    ["Dr. Meera Joseph","Ophthalmology","Eye Specialist","Room 108","Y",12]
  ];
  const insD=db.prepare("INSERT INTO doctors(name,department,specialization,room,prefix,avg_minutes) VALUES(?,?,?,?,?,?)");
  for(const d of extraDoctors)
    if(!db.prepare("SELECT 1 AS x FROM doctors WHERE name=?").get(d[0]))insD.run(...d);
  const doctors=db.prepare("SELECT * FROM doctors WHERE active=1 ORDER BY id").all();
  const patients=[
    ["Murugan S",52,"9843012345"],["Lakshmi R",45,"9843023456"],["Arun Kumar",28,"9843034567"],
    ["Kavitha M",34,"9843045678"],["Selvam P",61,"9843056789"],["Divya Sri",23,"9843067890"],
    ["Ramesh V",47,"9843078901"],["Anitha K",31,"9843089012"],["Prakash N",39,"9843090123"],
    ["Vijaya L",58,"9843101234"],["Deepak R",26,"9843112345"],["Revathi S",42,"9843123456"],
    ["Suresh B",55,"9843134567"],["Nithya A",29,"9843145678"],["Mani K",66,"9843156789"],
    ["Priya D",25,"9843167890"],["Rajendran T",70,"9843178901"],["Shanthi V",49,"9843189012"],
    ["Kumaravel G",37,"9843190123"],["Bhavani R",33,"9843201234"],["Ashok M",44,"9843212345"],
    ["Geetha N",51,"9843223456"],["Vinoth K",30,"9843234567"],["Malathi S",57,"9843245678"]
  ];
  const day=today(),now=Date.now();
  let pi=0;
  const insT=db.prepare("INSERT OR IGNORE INTO tokens(doctor_id,day,number,label,name,age,phone,priority,status,created_at,called_at,done_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)");
  doctors.forEach((d,di)=>{
    const count=4+(di%4); /* 4-7 patients per doctor */
    for(let i=1;i<=count;i++){
      const p=patients[pi++%patients.length];
      const emergency=(di===0&&i===count)?1:0;
      const status=i===1?"done":i===2?"serving":"waiting";
      const created=now-(count-i+2)*9*60000;
      insT.run(d.id,day,i,(emergency?"E":"")+d.prefix+"-"+String(i).padStart(3,"0"),
        p[0],p[1],p[2],emergency,status,created,
        status==="waiting"?null:created+18*60000,
        status==="done"?created+30*60000:null);
    }
  });
  const insA=db.prepare("INSERT INTO appointments(doctor_id,name,phone,day,time,created_at) VALUES(?,?,?,?,?,?)");
  const tomorrow=dayOf(new Date(now+86400000));
  [["Kavitha M","9843045678",day,"11:30"],["Arun Kumar","9843034567",day,"12:00"],
   ["Lakshmi R","9843023456",day,"15:30"],["Deepak R","9843112345",tomorrow,"10:00"],
   ["Nithya A","9843145678",tomorrow,"10:30"],["Suresh B","9843134567",tomorrow,"11:00"]
  ].forEach((a,i)=>{const d=doctors[i%doctors.length];if(d)insA.run(d.id,a[0],a[1],a[2],a[3],now-3600000);});
  const insC=db.prepare("INSERT OR IGNORE INTO counters(kind,day,number,label,name,phone,status,created_at,called_at) VALUES(?,?,?,?,?,?,?,?,?)");
  [["pharmacy",1,"PH-001","Murugan S","serving"],["pharmacy",2,"PH-002","Kavitha M","waiting"],
   ["pharmacy",3,"PH-003","Selvam P","waiting"],["lab",1,"LAB-001","Arun Kumar","serving"],
   ["lab",2,"LAB-002","Divya Sri","waiting"],["lab",3,"LAB-003","Ramesh V","waiting"]
  ].forEach((c,i)=>insC.run(c[0],day,c[1],c[2],c[3],"98430"+String(10000+i),c[4],now-(6-i)*7*60000,c[4]==="serving"?now-5*60000:null));
  db.prepare("INSERT INTO settings(key,value) VALUES('demo_seeded','1') ON CONFLICT(key) DO UPDATE SET value='1'").run();
  audit("system","demo data loaded");
})();

const sessions=new Map(),fails=new Map();
function getSession(req){const m=/(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie||"");const s=m&&sessions.get(m[1]);return s&&s.exp>Date.now()?s:null;}
function computeStatus(d){
  if(db.prepare("SELECT 1 AS x FROM leaves WHERE doctor_id=? AND day=?").get(d.id,today()))return"On leave today";
  if(d.mode==="manual")return d.manual_status;
  const n=nowHM();
  if(!d.arrival||n<d.arrival)return"Not arrived yet";
  if(d.till&&n>=d.till)return"Left for the day";
  if(d.lunch_from&&d.lunch_to&&n>=d.lunch_from&&n<d.lunch_to)return"On lunch break";
  return"Available";
}
function doctorView(d,staff){
  const day=today();
  const w=db.prepare("SELECT COUNT(*) AS c FROM tokens WHERE doctor_id=? AND day=? AND status='waiting'").get(d.id,day).c;
  const em=db.prepare("SELECT COUNT(*) AS c FROM tokens WHERE doctor_id=? AND day=? AND status='waiting' AND priority=1").get(d.id,day).c;
  const s=db.prepare("SELECT label,name FROM tokens WHERE doctor_id=? AND day=? AND status='serving'").get(d.id,day);
  const done=db.prepare("SELECT AVG(called_at-created_at) AS a,COUNT(*) AS c FROM tokens WHERE doctor_id=? AND called_at IS NOT NULL").get(d.id);
  const actualAvg=done.c>=3?Math.max(2,Math.round(done.a/60000)):d.avg_minutes;
  const privacy=getSettings().privacy==="1";
  return{id:d.id,name:d.name,department:d.department,specialization:d.specialization,room:d.room,prefix:d.prefix,
    branch_id:d.branch_id,active:d.active,status:computeStatus(d),mode:d.mode,manual_status:d.manual_status,
    arrival:d.arrival,lunch_from:d.lunch_from,lunch_to:d.lunch_to,till:d.till,avg_minutes:d.avg_minutes,
    notice:d.notice,waiting:w,emergency:em,serving:s?s.label:"",
    servingName:s?(staff||!privacy?s.name:""):"",
    estMinutes:w*actualAvg,aiAvgMinutes:actualAvg,aiConfidence:done.c>=10?"High":done.c>=3?"Medium":"Low (new doctor)"};
}
const getDoc=id=>db.prepare("SELECT * FROM doctors WHERE id=?").get(+id);
const routes=[];
function R(method,p,role,fn){routes.push({method,role,fn,keys:[...p.matchAll(/:(\w+)/g)].map(x=>x[1]),re:new RegExp("^"+p.replace(/:(\w+)/g,"([^/]+)")+"$")});}
const bad=(res,msg,code=400)=>res.json({error:msg},code);

/* auth */
R("POST","/api/login",null,(req,res)=>{
  const ip=req.socket.remoteAddress,f=fails.get(ip);
  if(f&&f.until>Date.now())return bad(res,"Too many attempts. Try after 5 minutes.",429);
  const u=db.prepare("SELECT * FROM users WHERE username=?").get(str(req.body.username,40));
  if(!u||!verify(String(req.body.password||""),u.pass)){
    const n=(f?f.n:0)+1;fails.set(ip,{n,until:n>=5?Date.now()+5*60000:0});
    return bad(res,"Wrong username or password",401);
  }
  fails.delete(ip);
  const sid=crypto.randomBytes(24).toString("hex");
  sessions.set(sid,{id:u.id,username:u.username,role:u.role,exp:Date.now()+12*3600000});
  res.setHeader("Set-Cookie",`sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);
  audit(u.username,"login");
  res.json({username:u.username,role:u.role,mustChange:!!u.must_change});
});
R("POST","/api/logout",null,(req,res)=>{
  const m=/(?:^|; )sid=([a-f0-9]+)/.exec(req.headers.cookie||"");if(m)sessions.delete(m[1]);
  res.setHeader("Set-Cookie","sid=; HttpOnly; Path=/; Max-Age=0");res.json({ok:true});
});
R("GET","/api/me","user",(req,res)=>{
  const u=db.prepare("SELECT must_change FROM users WHERE id=?").get(req.user.id);
  res.json({username:req.user.username,role:req.user.role,mustChange:!!(u&&u.must_change)});
});
R("POST","/api/password","user",(req,res)=>{
  const u=db.prepare("SELECT * FROM users WHERE id=?").get(req.user.id);
  const next=String(req.body.next||"");
  if(!u||!verify(String(req.body.current||""),u.pass))return bad(res,"Current password is wrong",401);
  if(next.length<8)return bad(res,"New password: min 8 characters");
  db.prepare("UPDATE users SET pass=?,must_change=0 WHERE id=?").run(hash(next),u.id);
  audit(req.user.username,"password changed");res.json({ok:true});
});

/* public state */
R("GET","/api/state",null,(req,res)=>{
  const s=getSession(req),staff=!!s,settings=getSettings();
  const docs=db.prepare("SELECT * FROM doctors WHERE active=1 ORDER BY department,name").all().map(d=>doctorView(d,staff));
  const counters={};
  for(const kind of["pharmacy","lab"]){
    const w=db.prepare("SELECT COUNT(*) AS c FROM counters WHERE kind=? AND day=? AND status='waiting'").get(kind,today()).c;
    const sv=db.prepare("SELECT label FROM counters WHERE kind=? AND day=? AND status='serving'").get(kind,today());
    counters[kind]={waiting:w,serving:sv?sv.label:""};
  }
  res.json({settings,doctors:docs,counters,branches:db.prepare("SELECT * FROM branches").all().map(r=>({...r})),
    user:s?{username:s.username,role:s.role}:null,serverTime:Date.now()});
});
R("GET","/api/track",null,(req,res)=>{
  const t=db.prepare("SELECT * FROM tokens WHERE doctor_id=? AND day=? AND number=?").get(+req.query.doctorId||0,today(),+req.query.number||0);
  if(!t)return bad(res,"Token not found for today",404);
  const d=getDoc(t.doctor_id);let ahead=0;
  if(t.status==="waiting"){
    ahead=db.prepare("SELECT COUNT(*) AS c FROM tokens WHERE doctor_id=? AND day=? AND status='waiting' AND (priority>? OR (priority=? AND number<?))")
      .get(t.doctor_id,today(),t.priority,t.priority,t.number).c;
    if(db.prepare("SELECT 1 AS x FROM tokens WHERE doctor_id=? AND day=? AND status='serving'").get(t.doctor_id,today()))ahead+=1;
  }
  const v=doctorView(d,false);
  res.json({label:t.label,status:t.status,priority:!!t.priority,ahead,estMinutes:ahead*v.aiAvgMinutes,doctor:d.name,room:d.room});
});
function issueToken(doctorId,name,age,phone,priority,actor){
  const d=db.prepare("SELECT * FROM doctors WHERE id=? AND active=1").get(+doctorId||0);
  if(!d)throw new Error("Choose a doctor");
  if(!name)throw new Error("Patient name required");
  if(db.prepare("SELECT 1 AS x FROM leaves WHERE doctor_id=? AND day=?").get(d.id,today()))
    throw new Error(d.name+" is on leave today");
  const day=today();
  const out=tx(()=>{
    const number=db.prepare("SELECT COALESCE(MAX(number),0)+1 AS n FROM tokens WHERE doctor_id=? AND day=?").get(d.id,day).n;
    const label=(priority?"E":"")+d.prefix+"-"+String(number).padStart(3,"0");
    const r=db.prepare("INSERT INTO tokens(doctor_id,day,number,label,name,age,phone,priority,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
      .run(d.id,day,number,label,name,age,phone,priority?1:0,Date.now());
    return{id:Number(r.lastInsertRowid),label,number};
  });
  audit(actor,"token "+out.label+" for "+d.name);
  const v=doctorView(d,false);
  return{...out,doctor:d.name,room:d.room,waiting:v.waiting,estMinutes:v.estMinutes};
}
/* patient self-token (public) */
R("POST","/api/self-token",null,(req,res)=>{
  try{
    const age=Math.min(120,Math.max(0,parseInt(req.body.age)||0))||null;
    res.json(issueToken(req.body.doctorId,str(req.body.name,60),age,str(req.body.phone,20),!!req.body.emergency,"patient"));
  }catch(e){bad(res,e.message);}
});
R("POST","/api/appointments",null,(req,res)=>{
  const d=db.prepare("SELECT * FROM doctors WHERE id=? AND active=1").get(+req.body.doctorId||0);
  const name=str(req.body.name,60),day=str(req.body.day,10),time=str(req.body.time,5);
  if(!d)return bad(res,"Choose a doctor");
  if(!name||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!timeOk(time)||!time)return bad(res,"Name, date and time required");
  if(day<today())return bad(res,"Choose today or a future date");
  if(db.prepare("SELECT 1 AS x FROM leaves WHERE doctor_id=? AND day=?").get(d.id,day))
    return bad(res,d.name+" is on leave on "+day);
  if(db.prepare("SELECT 1 AS x FROM appointments WHERE doctor_id=? AND day=? AND time=? AND status='booked'").get(d.id,day,time))
    return bad(res,"That slot is already booked. Choose another time.");
  const r=db.prepare("INSERT INTO appointments(doctor_id,name,phone,day,time,created_at) VALUES(?,?,?,?,?,?)")
    .run(d.id,name,str(req.body.phone,20),day,time,Date.now());
  audit("patient","appointment "+day+" "+time+" "+d.name);
  res.json({id:Number(r.lastInsertRowid),doctor:d.name,room:d.room,day,time});
});

/* staff */
function requireNoMustChange(req,res){
  const u=db.prepare("SELECT must_change FROM users WHERE id=?").get(req.user.id);
  if(u&&u.must_change){bad(res,"Change your default password first",403);return true;}
  return false;
}
R("GET","/api/queue/:doctorId","user",(req,res)=>{
  res.json(db.prepare("SELECT id,label,name,age,phone,priority,status,created_at FROM tokens WHERE doctor_id=? AND day=? ORDER BY priority DESC,number")
    .all(+req.params.doctorId,today()).map(r=>({...r})));
});
R("POST","/api/tokens","user",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  try{
    const age=Math.min(120,Math.max(0,parseInt(req.body.age)||0))||null;
    res.json(issueToken(req.body.doctorId,str(req.body.name,60),age,str(req.body.phone,20),!!req.body.emergency,req.user.username));
  }catch(e){bad(res,e.message);}
});
R("POST","/api/tokens/:id/status","user",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const st=req.body.status;
  if(!["waiting","done","skipped"].includes(st))return bad(res,"Bad status");
  const r=db.prepare("UPDATE tokens SET status=?,done_at=? WHERE id=?").run(st,st==="waiting"?null:Date.now(),+req.params.id);
  if(!r.changes)return bad(res,"Token not found",404);
  audit(req.user.username,"token "+req.params.id+" -> "+st);res.json({ok:true});
});
R("POST","/api/doctors/:id/next","user",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const d=getDoc(req.params.id);if(!d)return bad(res,"Doctor not found",404);
  const day=today(),now=Date.now();
  const nxt=tx(()=>{
    db.prepare("UPDATE tokens SET status='done',done_at=? WHERE doctor_id=? AND day=? AND status='serving'").run(now,d.id,day);
    const n=db.prepare("SELECT * FROM tokens WHERE doctor_id=? AND day=? AND status='waiting' ORDER BY priority DESC,number LIMIT 1").get(d.id,day);
    if(n)db.prepare("UPDATE tokens SET status='serving',called_at=? WHERE id=?").run(now,n.id);
    return n;
  });
  audit(req.user.username,"call next "+d.name+" "+(nxt?nxt.label:"-"));
  res.json({serving:nxt?nxt.label:"",name:nxt?nxt.name:"",doctor:d.name,room:d.room});
});
R("PATCH","/api/doctors/:id","user",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const d=getDoc(req.params.id);if(!d)return bad(res,"Doctor not found",404);
  const b=req.body||{},admin=req.user.role==="admin",sets=[],vals=[];
  const add=(c,v)=>{sets.push(c+"=?");vals.push(v);};
  if(b.mode!==undefined){if(!["auto","manual"].includes(b.mode))return bad(res,"Bad mode");add("mode",b.mode);}
  const STATUSES=["Available","On lunch break","Not arrived yet","Left for the day"];
  if(b.manual_status!==undefined){if(!STATUSES.includes(b.manual_status))return bad(res,"Bad status");add("manual_status",b.manual_status);}
  for(const k of["arrival","lunch_from","lunch_to","till"])if(b[k]!==undefined){if(!timeOk(b[k]))return bad(res,"Bad time: "+k);add(k,b[k]);}
  if(b.avg_minutes!==undefined)add("avg_minutes",Math.min(120,Math.max(1,parseInt(b.avg_minutes)||10)));
  if(b.notice!==undefined)add("notice",str(b.notice,120));
  if(admin){
    if(b.name!==undefined)add("name",str(b.name,60)||"Doctor");
    if(b.department!==undefined)add("department",str(b.department,40)||"General");
    if(b.specialization!==undefined)add("specialization",str(b.specialization,60));
    if(b.room!==undefined)add("room",str(b.room,30));
    if(b.prefix!==undefined)add("prefix",str(b.prefix,3).toUpperCase()||"A");
    if(b.branch_id!==undefined)add("branch_id",+b.branch_id||1);
    if(b.active!==undefined)add("active",b.active?1:0);
  }
  if(!sets.length)return bad(res,"Nothing to update");
  db.prepare(`UPDATE doctors SET ${sets.join(", ")} WHERE id=?`).run(...vals,d.id);
  audit(req.user.username,"doctor updated "+d.name);
  res.json(doctorView(getDoc(d.id),true));
});
/* counters: pharmacy / lab */
R("GET","/api/counters/:kind","user",(req,res)=>{
  res.json(db.prepare("SELECT id,label,name,phone,status,created_at FROM counters WHERE kind=? AND day=? ORDER BY number")
    .all(req.params.kind,today()).map(r=>({...r})));
});
R("POST","/api/counters/:kind","user",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const kind=req.params.kind;if(!["pharmacy","lab"].includes(kind))return bad(res,"Bad counter");
  const name=str(req.body.name,60);if(!name)return bad(res,"Patient name required");
  const day=today(),pre=kind==="pharmacy"?"PH":"LAB";
  const out=tx(()=>{
    const number=db.prepare("SELECT COALESCE(MAX(number),0)+1 AS n FROM counters WHERE kind=? AND day=?").get(kind,day).n;
    const label=pre+"-"+String(number).padStart(3,"0");
    db.prepare("INSERT INTO counters(kind,day,number,label,name,phone,created_at) VALUES(?,?,?,?,?,?,?)")
      .run(kind,day,number,label,name,str(req.body.phone,20),Date.now());
    return{label};
  });
  audit(req.user.username,kind+" token "+out.label);res.json(out);
});
R("POST","/api/counters/:kind/next","user",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const kind=req.params.kind,day=today(),now=Date.now();
  const nxt=tx(()=>{
    db.prepare("UPDATE counters SET status='done',done_at=? WHERE kind=? AND day=? AND status='serving'").run(now,kind,day);
    const n=db.prepare("SELECT * FROM counters WHERE kind=? AND day=? AND status='waiting' ORDER BY number LIMIT 1").get(kind,day);
    if(n)db.prepare("UPDATE counters SET status='serving',called_at=? WHERE id=?").run(now,n.id);
    return n;
  });
  audit(req.user.username,kind+" call next "+(nxt?nxt.label:"-"));
  res.json({serving:nxt?nxt.label:"",name:nxt?nxt.name:""});
});
R("GET","/api/history","user",(req,res)=>{
  const q="%"+str(req.query.q,60)+"%";
  const tokens=db.prepare(`SELECT t.day,t.label,t.name,t.phone,t.status,d.name AS doctor FROM tokens t JOIN doctors d ON d.id=t.doctor_id
    WHERE t.name LIKE ? OR t.phone LIKE ? ORDER BY t.created_at DESC LIMIT 50`).all(q,q).map(r=>({...r}));
  const appts=db.prepare(`SELECT a.day,a.time,a.name,a.phone,a.status,d.name AS doctor FROM appointments a JOIN doctors d ON d.id=a.doctor_id
    WHERE a.name LIKE ? OR a.phone LIKE ? ORDER BY a.created_at DESC LIMIT 50`).all(q,q).map(r=>({...r}));
  res.json({tokens,appointments:appts});
});
R("GET","/api/appointments","user",(req,res)=>{
  res.json(db.prepare(`SELECT a.*,d.name AS doctor,d.room FROM appointments a JOIN doctors d ON d.id=a.doctor_id
    WHERE a.day>=? ORDER BY a.day,a.time LIMIT 200`).all(today()).map(r=>({...r})));
});

/* admin */
R("PUT","/api/settings","admin",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const b=req.body||{},name=str(b.hospital_name,60);
  if(!name)return bad(res,"Hospital name required");
  const up=db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
  up.run("hospital_name",name);up.run("tagline",str(b.tagline,100));up.run("phone",str(b.phone,30));
  if(b.privacy!==undefined)up.run("privacy",b.privacy?"1":"0");
  if(b.voice_lang!==undefined)up.run("voice_lang",["ta-IN","en-IN","hi-IN"].includes(b.voice_lang)?b.voice_lang:"ta-IN");
  audit(req.user.username,"settings updated");res.json(getSettings());
});
R("POST","/api/doctors","admin",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const name=str(req.body.name,60);if(!name)return bad(res,"Name required");
  const r=db.prepare("INSERT INTO doctors(name,department,specialization,room,prefix,branch_id) VALUES(?,?,?,?,?,?)")
    .run(name,str(req.body.department,40)||"General",str(req.body.specialization,60),str(req.body.room,30),
      str(req.body.prefix,3).toUpperCase()||"A",+req.body.branch_id||1);
  audit(req.user.username,"doctor added "+name);res.json({id:Number(r.lastInsertRowid)});
});
R("GET","/api/doctors/all","admin",(req,res)=>{
  res.json(db.prepare("SELECT * FROM doctors ORDER BY department,name").all().map(d=>doctorView(d,true)));
});
R("POST","/api/branches","admin",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const name=str(req.body.name,60);if(!name)return bad(res,"Branch name required");
  const r=db.prepare("INSERT INTO branches(name,address) VALUES(?,?)").run(name,str(req.body.address,120));
  audit(req.user.username,"branch added "+name);res.json({id:Number(r.lastInsertRowid)});
});
R("POST","/api/leaves","admin",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const day=str(req.body.day,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return bad(res,"Pick a leave date");
  db.prepare("INSERT OR REPLACE INTO leaves(doctor_id,day,reason) VALUES(?,?,?)")
    .run(+req.body.doctorId||0,day,str(req.body.reason,80));
  audit(req.user.username,"leave marked "+day);res.json({ok:true});
});
R("GET","/api/leaves","admin",(req,res)=>{
  res.json(db.prepare(`SELECT l.*,d.name AS doctor FROM leaves l JOIN doctors d ON d.id=l.doctor_id WHERE l.day>=? ORDER BY l.day`)
    .all(today()).map(r=>({...r})));
});
R("DELETE","/api/leaves/:id","admin",(req,res)=>{
  db.prepare("DELETE FROM leaves WHERE id=?").run(+req.params.id);res.json({ok:true});
});
R("GET","/api/users","admin",(req,res)=>
  res.json(db.prepare("SELECT id,username,role,must_change FROM users ORDER BY id").all().map(r=>({...r}))));
R("POST","/api/users","admin",(req,res)=>{
  if(requireNoMustChange(req,res))return;
  const u=str(req.body.username,40),p=String(req.body.password||"");
  const role=["admin","reception","pharmacy","lab"].includes(req.body.role)?req.body.role:"reception";
  if(!/^[a-zA-Z0-9_.-]{3,}$/.test(u))return bad(res,"Username: min 3 letters/numbers");
  if(p.length<8)return bad(res,"Password: min 8 characters");
  if(db.prepare("SELECT 1 AS x FROM users WHERE username=?").get(u))return bad(res,"Username already exists");
  db.prepare("INSERT INTO users(username,pass,role,must_change) VALUES(?,?,?,1)").run(u,hash(p),role);
  audit(req.user.username,"staff created "+u);res.json({ok:true});
});
R("DELETE","/api/users/:id","admin",(req,res)=>{
  if(+req.params.id===req.user.id)return bad(res,"You cannot delete yourself");
  db.prepare("DELETE FROM users WHERE id=?").run(+req.params.id);
  audit(req.user.username,"staff deleted "+req.params.id);res.json({ok:true});
});
R("GET","/api/reports","admin",(req,res)=>{
  const days=Math.min(365,Math.max(1,parseInt(req.query.days)||7));
  const from=dayOf(new Date(Date.now()-(days-1)*86400000));
  const rows=db.prepare(`SELECT t.day,d.name AS doctor,d.department,COUNT(*) AS total,
    SUM(CASE WHEN t.status='done' THEN 1 ELSE 0 END) AS done,
    SUM(CASE WHEN t.status='skipped' THEN 1 ELSE 0 END) AS skipped,
    SUM(t.priority) AS emergency,
    AVG(CASE WHEN t.called_at IS NOT NULL THEN t.called_at-t.created_at END) AS wait_ms
    FROM tokens t JOIN doctors d ON d.id=t.doctor_id WHERE t.day>=?
    GROUP BY t.day,t.doctor_id ORDER BY t.day DESC,d.name`).all(from);
  const hourly=db.prepare(`SELECT CAST(strftime('%H',created_at/1000,'unixepoch','localtime') AS INTEGER) AS hour,COUNT(*) AS c
    FROM tokens WHERE day>=? GROUP BY hour ORDER BY hour`).all(from).map(r=>({...r}));
  res.json({rows:rows.map(r=>({day:r.day,doctor:r.doctor,department:r.department,total:r.total,done:r.done,
    skipped:r.skipped,emergency:r.emergency,avg_wait_min:r.wait_ms?Math.round(r.wait_ms/60000):0})),hourly});
});
R("GET","/api/audit","admin",(req,res)=>{
  res.json(db.prepare("SELECT * FROM audit ORDER BY id DESC LIMIT 100").all().map(r=>({...r})));
});
R("GET","/api/backup","admin",(req,res)=>{
  const dump={exportedAt:new Date().toISOString(),settings:getSettings(),
    branches:db.prepare("SELECT * FROM branches").all().map(r=>({...r})),
    doctors:db.prepare("SELECT * FROM doctors").all().map(r=>({...r})),
    tokens:db.prepare("SELECT * FROM tokens ORDER BY id DESC LIMIT 5000").all().map(r=>({...r})),
    appointments:db.prepare("SELECT * FROM appointments ORDER BY id DESC LIMIT 5000").all().map(r=>({...r})),
    counters:db.prepare("SELECT * FROM counters ORDER BY id DESC LIMIT 5000").all().map(r=>({...r}))};
  audit(req.user.username,"backup exported");res.json(dump);
});

/* server */
function readBody(req){return new Promise((resolve,reject)=>{let b="";
  req.on("data",c=>{b+=c;if(b.length>200000){reject(new Error("Body too large"));req.destroy();}});
  req.on("end",()=>{try{resolve(b?JSON.parse(b):{});}catch(e){resolve({});}});
  req.on("error",reject);});}
async function handleApi(req,res){
  for(const r of routes){
    if(r.method!==req.method)continue;
    const m=r.re.exec(req.path);if(!m)continue;
    req.params={};r.keys.forEach((k,i)=>req.params[k]=decodeURIComponent(m[i+1]));
    if(r.role){
      const s=getSession(req);
      if(!s)return bad(res,"Login required",401);
      if(r.role==="admin"&&s.role!=="admin")return bad(res,"Admin only",403);
      req.user=s;
    }
    req.body=req.method==="GET"||req.method==="DELETE"?{}:await readBody(req);
    return r.fn(req,res);
  }
  bad(res,"Not found",404);
}
const TYPES={".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",
  ".css":"text/css; charset=utf-8",".png":"image/png",".jpg":"image/jpeg",".ico":"image/x-icon",".svg":"image/svg+xml"};
function serveStatic(req,res){
  let name;try{name=decodeURIComponent(req.path);}catch(e){name="/";}
  if(name==="/")name="/index.html";
  const file=path.join(PUB,name);
  if(!file.startsWith(PUB+path.sep)){res.writeHead(403);return res.end("Forbidden");}
  fs.readFile(file,(err,buf)=>{
    if(err){res.writeHead(404,{"Content-Type":"text/plain"});return res.end("Not found");}
    res.writeHead(200,{"Content-Type":TYPES[path.extname(file)]||"application/octet-stream","Cache-Control":"no-cache"});
    res.end(buf);
  });
}
http.createServer(async(req,res)=>{
  res.json=(o,code=200)=>{res.writeHead(code,{"Content-Type":"application/json; charset=utf-8"});res.end(JSON.stringify(o));};
  try{
    const u=new URL(req.url,"http://localhost");
    req.path=u.pathname;req.query=Object.fromEntries(u.searchParams);
    if(req.path.startsWith("/api/"))await handleApi(req,res);else serveStatic(req,res);
  }catch(e){console.error(e);if(!res.headersSent)res.json({error:"Server error"},500);}
}).listen(PORT,"0.0.0.0",()=>{
  console.log("==============================================");
  console.log(" Hospital Queue Pro is RUNNING (Node "+process.version+")");
  console.log(" Patients : http://localhost:"+PORT);
  console.log(" Staff    : admin / Admin@123");
  console.log("            reception / Reception@123");
  console.log("            pharmacy / Pharmacy@123");
  console.log("            lab / Lab@123");
  console.log(" First login-la password change pannunga!");
  console.log(" Stop     : Ctrl + C");
  console.log("==============================================");
});

"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let STATE={settings:{},doctors:[],counters:{},branches:[],user:null};
let lang=localStorage.getItem("hq_lang")||"en";
let soundOn=false,lastServing={};
const T={
  en:{updated:"Updated"},
  ta:{updated:"புதுப்பிக்கப்பட்டது"}
};
function toast(msg){const t=$("toast");t.textContent=msg;t.classList.add("show");clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove("show"),3400);}
async function api(url,opts={}){
  const r=await fetch(url,{headers:{"Content-Type":"application/json"},...opts,
    body:opts.body?JSON.stringify(opts.body):undefined});
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(data.error||"Something went wrong");
  return data;
}
function speak(text){
  if(!("speechSynthesis"in window))return;
  speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(text);
  const langCode=STATE.settings.voice_lang||"ta-IN";
  const voices=speechSynthesis.getVoices();
  const female=["female","pallavi","heera","kalpana","veena","lekha","priya","google தமிழ்","zira","samantha"];
  const pick=voices.find(v=>v.lang.toLowerCase()===langCode.toLowerCase()&&female.some(f=>v.name.toLowerCase().includes(f)))
    ||voices.find(v=>v.lang.toLowerCase().startsWith(langCode.slice(0,2)));
  if(pick)u.voice=pick;
  u.lang=langCode;u.rate=.88;u.pitch=1.18;u.volume=1;
  speechSynthesis.speak(u);
}
function badgeClass(s){return s==="Available"?"ok":(s==="On lunch break"||s==="Not arrived yet")?"warn":"bad";}

/* particles */
(function(){
  const c=$("particles"),x=c.getContext("2d");let w,h;const pts=[];
  const resize=()=>{w=c.width=innerWidth;h=c.height=innerHeight;};resize();addEventListener("resize",resize);
  const cols=["#ffd9a8","#a7f3d0","#ffffff","#e09a52"];
  for(let i=0;i<55;i++)pts.push({x:Math.random()*2000,y:Math.random()*1200,r:1+Math.random()*2.6,s:.2+Math.random()*.7,c:cols[i%4]});
  (function draw(){x.clearRect(0,0,w,h);pts.forEach(p=>{p.y-=p.s;if(p.y<-10){p.y=h+10;p.x=Math.random()*w;}
    x.globalAlpha=.65;x.fillStyle=p.c;x.beginPath();x.arc(p.x%w,p.y,p.r,0,7);x.fill();});
    x.globalAlpha=1;requestAnimationFrame(draw);})();
})();

/* tabs */
document.querySelectorAll("#tabs button").forEach(b=>b.addEventListener("click",()=>showView(b.dataset.view)));
function showView(v){
  document.querySelectorAll("#tabs button").forEach(b=>b.classList.toggle("active",b.dataset.view===v));
  document.querySelectorAll(".view").forEach(s=>s.classList.toggle("active",s.id==="view-"+v));
  if(v==="reception")loadQueue();
  if(v==="counters"){loadCounter("pharmacy");loadCounter("lab");}
  if(v==="admin")loadAdmin();
  if(v==="tour")renderTour();
  window.scrollTo({top:0,behavior:"smooth"});
}

/* auth */
$("loginBtn").onclick=()=>{$("loginModal").hidden=false;$("liUser").focus();};
$("liClose").onclick=()=>$("loginModal").hidden=true;
async function login(){
  try{
    const r=await api("/api/login",{method:"POST",body:{username:$("liUser").value,password:$("liPass").value}});
    $("loginModal").hidden=true;toast("Welcome "+r.username+" ("+r.role+")");
    if(r.mustChange)toast("⚠ Default password — Admin-la password change pannunga!");
    await refresh();
    showView(r.role==="admin"?"admin":r.role==="pharmacy"||r.role==="lab"?"counters":"reception");
  }catch(e){$("liMsg").textContent=e.message;$("liMsg").classList.add("err");}
}
$("liBtn").onclick=login;
$("liPass").onkeydown=e=>{if(e.key==="Enter")login();};
$("logoutBtn").onclick=async()=>{await api("/api/logout",{method:"POST",body:{}});toast("Logged out");await refresh();showView("patient");};

/* render */
function fillDoctorSelects(){
  const opts=STATE.doctors.map(d=>`<option value="${d.id}">${esc(d.name)} — ${esc(d.department)} (${esc(d.room)})</option>`).join("");
  ["stDoctor","trDoctor","apDoctor","rcDoctor","roomDoctor","lvDoctor"].forEach(id=>{
    const el=$(id),old=el.value;el.innerHTML=opts;if(old)el.value=old;
  });
  $("nBranch").innerHTML=STATE.branches.map(b=>`<option value="${b.id}">${esc(b.name)}</option>`).join("");
}
function render(){
  const s=STATE.settings;
  $("brandName").textContent=s.hospital_name||"Hospital";
  $("brandTag").textContent=s.tagline||"";
  $("brandPhone").textContent=s.phone||"";
  $("tvBrand").textContent=s.hospital_name||"Hospital";
  document.title=(s.hospital_name||"Hospital")+" — Queue";
  $("who").textContent=STATE.user?STATE.user.username+" ("+STATE.user.role+")":"";
  $("loginBtn").hidden=!!STATE.user;$("logoutBtn").hidden=!STATE.user;
  $("statDoctors").textContent=STATE.doctors.length;
  $("statWaiting").textContent=STATE.doctors.reduce((a,d)=>a+d.waiting,0);
  $("statEmergency").textContent=STATE.doctors.reduce((a,d)=>a+d.emergency,0);
  const serving=STATE.doctors.find(d=>d.serving);
  $("heroServing").textContent=serving?serving.serving:"—";
  $("heroDoctor").textContent=serving?serving.name+" · "+serving.room:"Doctor queue live";
  fillDoctorSelects();
  $("doctorCards").innerHTML=STATE.doctors.map(d=>`
    <article class="doc-card reveal visible">
      <span class="badge ${badgeClass(d.status)}">${esc(d.status)}</span>
      <h4>${esc(d.name)}</h4>
      <p>${esc(d.department)}${d.specialization?" · "+esc(d.specialization):""}</p>
      <p>📍 ${esc(d.room)} · ⏰ ${esc(d.arrival)}–${esc(d.till)}</p>
      ${d.notice?`<p class="notice">${esc(d.notice)}</p>`:""}
      <div class="doc-nums">
        <div><b>${esc(d.serving||"—")}</b><span>Now serving</span></div>
        <div><b>${d.waiting}</b><span>Waiting</span></div>
        <div><b>${d.estMinutes}m</b><span>AI estimate</span></div>
      </div>
      <p>🤖 AI avg ${d.aiAvgMinutes} min/patient · confidence ${esc(d.aiConfidence)}</p>
    </article>`).join("")||"<p class='card'>Doctors add pannunga Admin-la.</p>";
  document.querySelectorAll(".doc-card").forEach(card=>{
    card.addEventListener("pointermove",e=>{
      const r=card.getBoundingClientRect(),px=(e.clientX-r.left)/r.width,py=(e.clientY-r.top)/r.height;
      card.style.transform=`rotateY(${(px-.5)*16}deg) rotateX(${(.5-py)*12}deg) translateY(-6px)`;
    });
    card.addEventListener("pointerleave",()=>card.style.transform="");
  });
  renderReceptionHead();renderTV();renderRoom();
  $("phWait").textContent=STATE.counters.pharmacy?.waiting??0;
  $("phServ").textContent=STATE.counters.pharmacy?.serving||"—";
  $("labWait").textContent=STATE.counters.lab?.waiting??0;
  $("labServ").textContent=STATE.counters.lab?.serving||"—";
  $("upd").textContent=new Date().toLocaleTimeString("en-IN");
}
async function refresh(){
  try{STATE=await api("/api/state");render();}
  catch(e){console.error(e);}
}
function currentDoctor(){return STATE.doctors.find(d=>d.id===+$("rcDoctor").value)||STATE.doctors[0];}
function renderReceptionHead(){
  const d=currentDoctor();if(!d)return;
  if($("rcDoctor").value!=String(d.id))$("rcDoctor").value=String(d.id);
  $("rcWait").textContent=d.waiting;$("rcServ").textContent=d.serving||"—";
  $("rcStat").textContent=d.status+" · "+d.room;
  $("rcSummary").innerHTML=STATE.doctors.map(x=>`<tr>
    <td><b>${esc(x.name)}</b><br><small>${esc(x.department)}</small></td>
    <td>${esc(x.room)}</td><td><span class="badge ${badgeClass(x.status)}">${esc(x.status)}</span></td>
    <td><b>${esc(x.serving||"—")}</b></td><td>${x.waiting}</td><td>${x.emergency?"🚨 "+x.emergency:"0"}</td>
    <td>${x.estMinutes} min</td></tr>`).join("");
}
$("rcDoctor").onchange=()=>{renderReceptionHead();loadQueue();};
async function loadQueue(){
  if(!STATE.user)return;
  const d=currentDoctor();if(!d)return;
  try{
    const rows=await api("/api/queue/"+d.id);
    $("rcQueue").innerHTML=rows.map(t=>`<tr>
      <td><b>${esc(t.label)}</b>${t.priority?" 🚨":""}</td><td>${esc(t.name)}</td><td>${esc(t.status)}</td>
      <td>
        ${t.status!=="done"?`<button class="mini green" data-act="done" data-id="${t.id}">Done</button>`:""}
        ${t.status==="waiting"?`<button class="mini red" data-act="skipped" data-id="${t.id}">Skip</button>`:""}
        ${t.status==="skipped"?`<button class="mini green" data-act="waiting" data-id="${t.id}">Recall</button>`:""}
        <button class="mini" data-act="pharmacy" data-name="${esc(t.name)}">💊 Pharmacy</button>
        <button class="mini" data-act="lab" data-name="${esc(t.name)}">🧪 Lab</button>
      </td></tr>`).join("")||"<tr><td colspan='4'>Queue empty</td></tr>";
    document.querySelectorAll("#rcQueue [data-act]").forEach(b=>b.onclick=async()=>{
      try{
        if(b.dataset.act==="pharmacy"||b.dataset.act==="lab"){
          const r=await api("/api/counters/"+b.dataset.act,{method:"POST",body:{name:b.dataset.name}});
          toast(b.dataset.act+" token "+r.label);
        }else{
          await api("/api/tokens/"+b.dataset.id+"/status",{method:"POST",body:{status:b.dataset.act}});
          toast("Token updated");
        }
        await refresh();loadQueue();
      }catch(e){toast(e.message);}
    });
  }catch(e){$("rcQueue").innerHTML="<tr><td colspan='4'>"+esc(e.message)+"</td></tr>";}
}
$("rcNext").onclick=async()=>{
  const d=currentDoctor();if(!d)return;
  try{
    const r=await api("/api/doctors/"+d.id+"/next",{method:"POST",body:{}});
    $("rcMsg").textContent=r.serving?"Now calling "+r.serving+" — "+r.name:"Queue empty";
    if(r.serving)speak("Token "+r.serving.split("").join(" ")+". "+r.doctor+", "+r.room+"-ku vaanga.");
    await refresh();loadQueue();
  }catch(e){$("rcMsg").textContent=e.message;$("rcMsg").classList.add("err");}
};
$("rcIssue").onclick=async()=>{
  try{
    const r=await api("/api/tokens",{method:"POST",body:{doctorId:+$("rcDoctor").value,name:$("rcName").value,
      age:$("rcAge").value,phone:$("rcPhone").value,emergency:$("rcEmergency").checked}});
    $("rcIssueMsg").textContent="Token "+r.label+" · waiting "+r.waiting+" · approx "+r.estMinutes+" min";
    $("rcName").value="";await refresh();loadQueue();
  }catch(e){$("rcIssueMsg").textContent=e.message;$("rcIssueMsg").classList.add("err");}
};
$("fSave").onclick=async()=>{
  const d=currentDoctor();if(!d)return;
  try{
    await api("/api/doctors/"+d.id,{method:"PATCH",body:{mode:$("fMode").value,manual_status:$("fStat").value,
      arrival:$("fArr").value,till:$("fTill").value,lunch_from:$("fLF").value,lunch_to:$("fLT").value,
      avg_minutes:+$("fAvg").value,notice:$("fNotice").value}});
    $("fMsg").textContent="Saved ✓";await refresh();
  }catch(e){$("fMsg").textContent=e.message;$("fMsg").classList.add("err");}
};
$("histBtn").onclick=async()=>{
  try{
    const r=await api("/api/history?q="+encodeURIComponent($("histQ").value));
    $("histOut").innerHTML=
      "<h4>Past tokens</h4>"+(r.tokens.map(t=>`<p>${esc(t.day)} · <b>${esc(t.label)}</b> · ${esc(t.name)} · ${esc(t.doctor)} · ${esc(t.status)}</p>`).join("")||"<p>No records</p>")+
      "<h4>Appointments</h4>"+(r.appointments.map(a=>`<p>${esc(a.day)} ${esc(a.time)} · ${esc(a.name)} · ${esc(a.doctor)} · ${esc(a.status)}</p>`).join("")||"<p>No records</p>");
  }catch(e){toast(e.message);}
};

/* patient actions */
function qrHTML(seed){
  let h=0;for(const c of seed)h=(h*31+c.charCodeAt(0))>>>0;
  let cells="";
  for(let i=0;i<121;i++){h=(h*1103515245+12345)>>>0;cells+=`<i class="${(h>>16)%2?"on":""}"></i>`;}
  return `<div class="qr">${cells}</div>`;
}
$("stBtn").onclick=async()=>{
  try{
    const r=await api("/api/self-token",{method:"POST",body:{doctorId:+$("stDoctor").value,name:$("stName").value,
      age:$("stAge").value,phone:$("stPhone").value,emergency:$("stEmergency").checked}});
    $("slip").hidden=false;
    $("slip").innerHTML=`<span>Your token</span><strong>${esc(r.label)}</strong>
      <p>${esc(r.doctor)} · ${esc(r.room)}</p><p>Waiting: ${r.waiting} · Approx ${r.estMinutes} minutes</p>
      ${qrHTML(r.label+r.doctor)}
      <div class="btns" style="justify-content:center">
        <button class="primary" onclick="window.print()">🖨️ Print Slip</button>
        <button class="alt" id="slipVoice">🔊 Voice</button>
      </div>`;
    $("slipVoice").onclick=()=>speak("உங்கள் டோக்கன் "+r.label.split("").join(" ")+". "+r.doctor+". தயவு செய்து காத்திருங்கள்.");
    $("stMsg").textContent="Token ready ✓";
    await refresh();
  }catch(e){$("stMsg").textContent=e.message;$("stMsg").classList.add("err");}
};
$("trBtn").onclick=async()=>{
  try{
    const r=await api(`/api/track?doctorId=${$("trDoctor").value}&number=${$("trNo").value}`);
    $("trMsg").textContent=`${r.label} · ${r.doctor} (${r.room}) · Status: ${r.status}`+
      (r.status==="waiting"?` · ${r.ahead} patients ahead · approx ${r.estMinutes} minutes`:"");
  }catch(e){$("trMsg").textContent=e.message;$("trMsg").classList.add("err");}
};
$("apBtn").onclick=async()=>{
  try{
    const r=await api("/api/appointments",{method:"POST",body:{doctorId:+$("apDoctor").value,name:$("apName").value,
      phone:$("apPhone").value,day:$("apDay").value,time:$("apTime").value}});
    $("apMsg").textContent=`Booked ✓ ${r.doctor} · ${r.day} ${r.time} · ${r.room}`;
  }catch(e){$("apMsg").textContent=e.message;$("apMsg").classList.add("err");}
};
$("voiceTestBtn").onclick=()=>{
  speak("வணக்கம் அன்பு. மருத்துவமனை வரிசை அமைப்புக்கு வரவேற்கிறோம். உங்கள் டோக்கன் எண்ணை கவனியுங்கள்.");
  toast("🔊 Tamil girl voice pesudhu...");
};
$("langBtn").onclick=()=>{
  lang=lang==="en"?"ta":"en";localStorage.setItem("hq_lang",lang);
  $("langBtn").textContent=lang==="en"?"தமிழ்":"English";
  toast(lang==="ta"?"தமிழ் தேர்ந்தெடுக்கப்பட்டது":"English selected");
};

/* counters */
async function loadCounter(kind){
  if(!STATE.user)return;
  const pre=kind==="pharmacy"?"ph":"lab";
  try{
    const rows=await api("/api/counters/"+kind);
    $(pre+"Queue").innerHTML=rows.map(t=>`<tr><td><b>${esc(t.label)}</b></td><td>${esc(t.name)}</td><td>${esc(t.status)}</td></tr>`).join("")
      ||"<tr><td>Queue empty</td></tr>";
  }catch(e){$(pre+"Queue").innerHTML="<tr><td>"+esc(e.message)+"</td></tr>";}
}
async function counterIssue(kind){
  const pre=kind==="pharmacy"?"ph":"lab";
  try{
    const r=await api("/api/counters/"+kind,{method:"POST",body:{name:$(pre+"Name").value}});
    $(pre+"Msg").textContent="Token "+r.label;$(pre+"Name").value="";
    await refresh();loadCounter(kind);
  }catch(e){$(pre+"Msg").textContent=e.message;}
}
async function counterNext(kind){
  const pre=kind==="pharmacy"?"ph":"lab";
  try{
    const r=await api("/api/counters/"+kind+"/next",{method:"POST",body:{}});
    $(pre+"Msg").textContent=r.serving?"Now calling "+r.serving+" — "+r.name:"Queue empty";
    if(r.serving&&soundOn)speak("Token "+r.serving.split("").join(" ")+". "+kind+" counter-ku vaanga.");
    await refresh();loadCounter(kind);
  }catch(e){$(pre+"Msg").textContent=e.message;}
}
$("phIssue").onclick=()=>counterIssue("pharmacy");
$("labIssue").onclick=()=>counterIssue("lab");
$("phNext").onclick=()=>counterNext("pharmacy");
$("labNext").onclick=()=>counterNext("lab");

/* TV + room */
let tvIndex=0;
function renderTV(){
  const docs=STATE.doctors;
  if(!docs.length){$("tvStage").innerHTML="<p>Doctors add pannunga</p>";$("tvList").innerHTML="";return;}
  const d=docs[tvIndex%docs.length];
  $("tvStage").innerHTML=`<div class="now">Now Serving</div><div class="token">${esc(d.serving||"—")}</div>
    <h3>${esc(d.name)}</h3><p>${esc(d.department)} · ${esc(d.room)} · ${esc(d.status)}</p>
    <p>Waiting: ${d.waiting} · Approx ${d.estMinutes} minutes</p>
    ${d.notice?`<p class="notice">${esc(d.notice)}</p>`:""}`;
  $("tvList").innerHTML=docs.map(x=>`<div class="tv-row"><span>${esc(x.name)}<br><small>${esc(x.room)} · waiting ${x.waiting}</small></span><b>${esc(x.serving||"—")}</b></div>`).join("");
  if(soundOn&&d.serving&&lastServing[d.id]!==d.serving){
    lastServing[d.id]=d.serving;
    speak("Token "+d.serving.split("").join(" ")+". "+d.name+", "+d.room+"-ku vaanga.");
  }
}
setInterval(()=>{tvIndex++;renderTV();},6000);
$("soundBtn").onclick=()=>{soundOn=true;$("soundBtn").textContent="🔊 Sound ON";speak("ஒலி இயக்கப்பட்டது.");};
function renderRoom(){
  const d=STATE.doctors.find(x=>x.id===+$("roomDoctor").value)||STATE.doctors[0];
  if(!d){$("roomStage").innerHTML="<p>Doctors add pannunga</p>";return;}
  $("roomStage").innerHTML=`<div>${esc(d.name)} · ${esc(d.room)}</div><div class="token">${esc(d.serving||"—")}</div>
    <div>${esc(d.status)} · Waiting ${d.waiting} · Approx ${d.estMinutes} minutes</div>`;
}
$("roomDoctor").onchange=renderRoom;
setInterval(()=>{
  const n=new Date();
  $("clock").textContent=n.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"});
  $("date").textContent=n.toLocaleDateString("en-IN",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
},1000);

/* tour */
function renderTour(){
  const depts=[...new Set(STATE.doctors.map(d=>d.department))];
  const icons={"General Medicine":"🩺","Paediatrics":"👶","Orthopaedics":"🦴","Gynaecology":"🌸"};
  $("tourScene").innerHTML=depts.map(dep=>{
    const docs=STATE.doctors.filter(d=>d.department===dep);
    return `<article class="tour-card" data-dep="${esc(dep)}"><span class="emoji">${icons[dep]||"🏥"}</span>
      <h4>${esc(dep)}</h4><p>${docs.length} doctor(s) · waiting ${docs.reduce((a,d)=>a+d.waiting,0)}</p></article>`;
  }).join("")+`
    <article class="tour-card" data-dep="Pharmacy"><span class="emoji">💊</span><h4>Pharmacy</h4><p>Medicine counter</p></article>
    <article class="tour-card" data-dep="Lab"><span class="emoji">🧪</span><h4>Lab</h4><p>Blood test &amp; scan</p></article>`;
  document.querySelectorAll(".tour-card").forEach(c=>c.onclick=()=>{
    const dep=c.dataset.dep;
    if(dep==="Pharmacy"||dep==="Lab"){
      $("tourDetail").innerHTML=`<b>${dep} counter</b> — waiting ${STATE.counters[dep.toLowerCase()]?.waiting??0}, serving ${esc(STATE.counters[dep.toLowerCase()]?.serving||"—")}`;
      return;
    }
    const docs=STATE.doctors.filter(d=>d.department===dep);
    $("tourDetail").innerHTML="<b>"+esc(dep)+"</b><br>"+docs.map(d=>
      `${esc(d.name)} · ${esc(d.room)} · ${esc(d.status)} · waiting ${d.waiting} · serving ${esc(d.serving||"—")}`).join("<br>");
    speak(dep+" department. "+docs.map(d=>d.name+", "+d.room).join(". "));
  });
}

/* admin */
let REPORT=[];
async function loadAdmin(){
  if(!STATE.user||STATE.user.role!=="admin"){
    $("pwWarn").hidden=true;
    if(STATE.user)toast("Admin page admin-ku mattum");
    return;
  }
  try{
    const me=await api("/api/me");$("pwWarn").hidden=!me.mustChange;
    const s=STATE.settings;
    $("sName").value=s.hospital_name||"";$("sTag").value=s.tagline||"";$("sPhone").value=s.phone||"";
    $("sPrivacy").checked=s.privacy==="1";$("sVoice").value=s.voice_lang||"ta-IN";
    $("branchList").innerHTML=STATE.branches.map(b=>`<p>🏥 <b>${esc(b.name)}</b> ${esc(b.address)}</p>`).join("");
    const docs=await api("/api/doctors/all");
    $("adminDocs").innerHTML=docs.map(d=>`<tr><td>${esc(d.name)}</td><td>${esc(d.department)}</td><td>${esc(d.room)}</td>
      <td><button class="mini ${d.active?"green":"red"}" data-doc="${d.id}" data-active="${d.active?0:1}">${d.active?"Active":"Inactive"}</button></td></tr>`).join("");
    document.querySelectorAll("[data-doc]").forEach(b=>b.onclick=async()=>{
      try{await api("/api/doctors/"+b.dataset.doc,{method:"PATCH",body:{active:+b.dataset.active}});await refresh();loadAdmin();}
      catch(e){toast(e.message);}
    });
    const users=await api("/api/users");
    $("users").innerHTML=users.map(u=>`<tr><td>${esc(u.username)}${u.must_change?" ⚠":""}</td><td>${esc(u.role)}</td>
      <td><button class="mini red" data-user="${u.id}">Delete</button></td></tr>`).join("");
    document.querySelectorAll("[data-user]").forEach(b=>b.onclick=async()=>{
      try{await api("/api/users/"+b.dataset.user,{method:"DELETE"});toast("Staff deleted");loadAdmin();}
      catch(e){toast(e.message);}
    });
    const leaves=await api("/api/leaves");
    $("leaveList").innerHTML=leaves.map(l=>`<p>${esc(l.day)} · ${esc(l.doctor)} ${esc(l.reason)}
      <button class="mini red" data-leave="${l.id}">Remove</button></p>`).join("")||"<p>No leave marked</p>";
    document.querySelectorAll("[data-leave]").forEach(b=>b.onclick=async()=>{
      await api("/api/leaves/"+b.dataset.leave,{method:"DELETE"});loadAdmin();refresh();
    });
    const appts=await api("/api/appointments");
    $("appts").innerHTML=appts.map(a=>`<tr><td>${esc(a.day)}</td><td>${esc(a.time)}</td><td>${esc(a.name)}</td><td>${esc(a.doctor)}</td></tr>`).join("")
      ||"<tr><td colspan='4'>No appointments</td></tr>";
    const audit=await api("/api/audit");
    $("audit").innerHTML=audit.map(a=>`<tr><td>${new Date(a.at).toLocaleString("en-IN")}</td><td>${esc(a.actor)}</td><td>${esc(a.action)}</td></tr>`).join("");
    loadReport();
  }catch(e){toast(e.message);}
}
$("sSave").onclick=async()=>{
  try{
    await api("/api/settings",{method:"PUT",body:{hospital_name:$("sName").value,tagline:$("sTag").value,
      phone:$("sPhone").value,privacy:$("sPrivacy").checked,voice_lang:$("sVoice").value}});
    $("sMsg").textContent="Saved ✓";await refresh();
  }catch(e){$("sMsg").textContent=e.message;$("sMsg").classList.add("err");}
};
$("bAdd").onclick=async()=>{
  try{await api("/api/branches",{method:"POST",body:{name:$("bName").value,address:$("bAddr").value}});
    toast("Branch added");await refresh();loadAdmin();}catch(e){toast(e.message);}
};
$("addDoc").onclick=async()=>{
  try{
    await api("/api/doctors",{method:"POST",body:{name:$("nName").value,department:$("nDept").value,
      specialization:$("nSpec").value,room:$("nRoom").value,prefix:$("nPre").value,branch_id:+$("nBranch").value}});
    $("docMsg").textContent="Doctor added ✓";await refresh();loadAdmin();
  }catch(e){$("docMsg").textContent=e.message;$("docMsg").classList.add("err");}
};
$("lvAdd").onclick=async()=>{
  try{await api("/api/leaves",{method:"POST",body:{doctorId:+$("lvDoctor").value,day:$("lvDay").value,reason:$("lvReason").value}});
    toast("Leave marked");await refresh();loadAdmin();}catch(e){toast(e.message);}
};
$("addUser").onclick=async()=>{
  try{
    await api("/api/users",{method:"POST",body:{username:$("uName").value,password:$("uPass").value,role:$("uRole").value}});
    $("userMsg").textContent="Account created ✓";loadAdmin();
  }catch(e){$("userMsg").textContent=e.message;$("userMsg").classList.add("err");}
};
$("pwBtn").onclick=async()=>{
  try{
    await api("/api/password",{method:"POST",body:{current:$("pwCur").value,next:$("pwNew").value}});
    $("pwMsg").textContent="Password changed ✓";$("pwWarn").hidden=true;
  }catch(e){$("pwMsg").textContent=e.message;$("pwMsg").classList.add("err");}
};
async function loadReport(){
  try{
    const r=await api("/api/reports?days="+$("repDays").value);
    REPORT=r.rows;
    $("rep").innerHTML=REPORT.map(x=>`<tr><td>${esc(x.day)}</td><td>${esc(x.doctor)}</td><td>${x.total}</td>
      <td>${x.done}</td><td>${x.emergency}</td><td>${x.avg_wait_min} min</td></tr>`).join("")
      ||"<tr><td colspan='6'>No data yet</td></tr>";
    drawChart(r.hourly);
  }catch(e){toast(e.message);}
}
$("repLoad").onclick=loadReport;
function drawChart(hourly){
  const c=$("chart"),x=c.getContext("2d");x.clearRect(0,0,c.width,c.height);
  x.fillStyle="#17352b";x.font="bold 17px Segoe UI";x.fillText("Peak time — tokens per hour",14,24);
  const max=Math.max(1,...hourly.map(h=>h.c));
  hourly.forEach((h,i)=>{
    const bw=34,bh=(h.c/max)*150,bx=24+i*46,by=205-bh;
    const g=x.createLinearGradient(0,by,0,205);g.addColorStop(0,"#e09a52");g.addColorStop(1,"#065f46");
    x.fillStyle=g;x.fillRect(bx,by,bw,bh);
    x.fillStyle="#17352b";x.font="13px Segoe UI";
    x.fillText(String(h.hour),bx+8,224);x.fillText(String(h.c),bx+10,by-6);
  });
  if(!hourly.length){x.fillStyle="#5f7268";x.fillText("No token data yet",14,70);}
}
function download(name,text,type){
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
$("csvBtn").onclick=()=>{
  const csv="Date,Doctor,Department,Total,Done,Skipped,Emergency,Avg wait min\n"+
    REPORT.map(r=>[r.day,r.doctor,r.department,r.total,r.done,r.skipped,r.emergency,r.avg_wait_min]
      .map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(",")).join("\n");
  download("hospital-report.csv",csv,"text/csv");toast("CSV downloaded");
};
$("backupBtn").onclick=async()=>{
  try{const data=await api("/api/backup");
    download("hospital-backup.json",JSON.stringify(data,null,2),"application/json");
    toast("Backup downloaded — safe-a vechukonga");
  }catch(e){toast(e.message);}
};

/* reveal + init */
const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)e.target.classList.add("visible");}),{threshold:.12});
document.querySelectorAll(".reveal").forEach(el=>io.observe(el));
$("apDay").value=new Date().toISOString().slice(0,10);
$("langBtn").textContent=lang==="en"?"தமிழ்":"English";
refresh();
setInterval(refresh,4000);

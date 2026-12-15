/* ---------- 로그인 + 저장소 연결 (Supabase) ----------
   앱 본체는 예전처럼 claude.use('db')를 쓰고, 여기서 그걸 Supabase 표(hb_docs)로 이어 줘요 */
(()=>{
const SB='https://owmhrfewpthobtruyfzn.supabase.co',KEY='sb_publishable_HGeQwWc4VMLi1B2_fvLr9w_y-vPCIZP',AK='hb.auth';
const $=id=>document.getElementById(id);
/* 로그인 화면도 마지막으로 쓴 밝기(기본은 밝게)로 보여요 */
try{const u=JSON.parse(localStorage.getItem('hhb.ui')||'null');document.documentElement.dataset.mode=u&&u.mode==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.mode='light'}
let auth=null;try{auth=JSON.parse(localStorage.getItem(AK)||'null')}catch(e){}
const err=(m,c,s)=>Object.assign(new Error(m),{code:c,status:s});
async function authReq(path,body){
  const r=await fetch(SB+'/auth/v1/'+path,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw err(j.msg||j.error_description||j.message||'error',j.error_code||j.code||j.error,r.status);
  return j;
}
function keep(j){auth={at:j.access_token,rt:j.refresh_token,exp:Date.now()+(j.expires_in||3600)*1000,uid:(j.user&&j.user.id)||(auth&&auth.uid)};try{localStorage.setItem(AK,JSON.stringify(auth))}catch(e){}}
function logout(){auth=null;try{localStorage.removeItem(AK)}catch(e){}location.reload()}
let refreshing=null;
async function token(force){
  if(!auth)throw err('nologin');
  if(!force&&Date.now()<auth.exp-60000)return auth.at;
  if(!refreshing)refreshing=authReq('token?grant_type=refresh_token',{refresh_token:auth.rt}).then(keep).catch(e=>{if(e.status>=400&&e.status<500)logout();throw e}).finally(()=>{refreshing=null});
  await refreshing;return auth.at;
}
async function rest(method,q,body,prefer){
  for(let i=0;i<2;i++){
    const t=await token(i>0);
    const h={apikey:KEY,Authorization:'Bearer '+t};if(body)h['Content-Type']='application/json';if(prefer)h.Prefer=prefer;
    const r=await fetch(SB+'/rest/v1/hb_docs'+q,{method,headers:h,body:body?JSON.stringify(body):undefined});
    if(r.status===401&&i===0)continue;
    if(!r.ok)throw err('db '+r.status,'db',r.status);
    return method==='GET'?r.json():null;
  }
}
/* 메모리에 받아 둔 내 문서들 (경로 → 내용) */
let cache=new Map(),loaded=false,sig='';const subs=[];
const parent=p=>p.slice(0,p.lastIndexOf('/'));
function snapFor(l){
  if(l.coll){const docs=[];for(const[p,d]of cache)if(parent(p)===l.key)docs.push({id:p.slice(l.key.length+1),data:()=>d});return {docs}}
  const d=cache.get(l.key);return {exists:d!==undefined,data:()=>d,metadata:{fromCache:false}};
}
function emit(){for(const l of subs)try{l.cb(snapFor(l))}catch(e){console.error(e)}}
async function pull(){
  const rows=await rest('GET','?select=path,data');
  const s=JSON.stringify(rows.map(r=>[r.path,r.data]).sort((a,b)=>a[0]<b[0]?-1:1));
  const first=!loaded;loaded=true;
  if(s===sig&&!first)return;sig=s;cache=new Map(rows.map(r=>[r.path,r.data]));emit();
}
function listen(l){subs.push(l);if(loaded)setTimeout(()=>l.cb(snapFor(l)),0);return()=>{const i=subs.indexOf(l);if(i>=0)subs.splice(i,1)}}
const enc=encodeURIComponent;
const DB={
  collection:key=>({onSnapshot:(cb,fail)=>listen({coll:true,key,cb,fail})}),
  doc:key=>({
    onSnapshot:(cb,fail)=>listen({coll:false,key,cb,fail}),
    set:async v=>{const data=JSON.parse(JSON.stringify(v));await rest('POST','?on_conflict=user_id,path',{path:key,coll:parent(key),data},'resolution=merge-duplicates,return=minimal');cache.set(key,data);sig='';emit()},
    delete:async()=>{await rest('DELETE','?path=eq.'+enc(key),null,'return=minimal');cache.delete(key);sig='';emit()}
  })
};
let pulling=false;
async function sync(){if(pulling||!auth||document.hidden)return;pulling=true;try{await pull()}catch(e){if(!loaded)subs.forEach(l=>l.fail&&l.fail(e))}finally{pulling=false}}
window.claude={use:async k=>k==='db'?DB:k==='user'?{id:async()=>auth&&auth.uid}:null};
window.hbLogout=logout;

function startApp(){
  $('login').hidden=true;
  const s=document.createElement('script');s.textContent=$('appcode').textContent;document.body.append(s);
  sync();setInterval(sync,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
  addEventListener('online',sync);
}
/* ---------- 로그인 화면 ---------- */
const msg=t=>{$('lgMsg').textContent=t};
const KO={invalid_credentials:'이메일이나 비밀번호가 맞지 않아요',email_not_confirmed:'가입 확인이 아직 안 됐어요. 메일함의 확인 링크를 누르거나 Claude에게 말해 주세요',user_already_exists:'이미 가입된 이메일이에요. 로그인을 눌러 주세요',weak_password:'비밀번호를 6자 이상으로 해 주세요',over_email_send_rate_limit:'잠시 뒤에 다시 해 주세요',validation_failed:'이메일 주소를 확인해 주세요'};
const koErr=e=>KO[e.code]||(e.message==='Failed to fetch'?'인터넷 연결을 확인해 주세요':'다시 해 주세요 ('+(e.code||e.message)+')');
async function go(kind){
  const email=$('lgEmail').value.trim(),pw=$('lgPw').value;
  if(!email||!pw){msg('이메일과 비밀번호를 넣어 주세요');return}
  $('lgIn').disabled=$('lgUp').disabled=true;msg(kind==='up'?'가입하는 중…':'로그인하는 중…');
  try{
    const j=kind==='up'?await authReq('signup',{email,password:pw}):await authReq('token?grant_type=password',{email,password:pw});
    if(j.access_token){keep(j);$('lgPw').value='';startApp()}
    else msg('가입됐어요. 메일함의 확인 링크를 누른 뒤(또는 Claude에게 "가입했어"라고 말한 뒤) 로그인을 눌러 주세요');
  }catch(e){msg(koErr(e))}
  finally{$('lgIn').disabled=$('lgUp').disabled=false}
}
$('lgForm').onsubmit=e=>{e.preventDefault();go('in')};
$('lgUp').onclick=()=>go('up');
if(auth&&auth.rt)startApp();else $('login').hidden=false;
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();

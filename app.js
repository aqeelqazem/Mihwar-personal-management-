import { FIREBASE_CONFIG, APP_CHECK_SITE_KEY } from './config.js';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const requiredFirebaseKeys=['apiKey','authDomain','projectId','appId'];
const missingFirebaseKeys=requiredFirebaseKeys.filter(k=>!FIREBASE_CONFIG[k] || String(FIREBASE_CONFIG[k]).includes('YOUR_'));
const configured=missingFirebaseKeys.length===0;
const DBKEY='mihwar-v1';
const emptyData=()=>({transactions:[],accounts:[],events:[],tasks:[],apps:[],notes:[],projects:[],settings:{baseCurrency:'IQD',usdRate:1500,theme:'system',displayCurrency:'both',budget:{},profileName:'',recurring:[],debts:[],savingsGoals:[],dashboardHidden:[]}});
let data=emptyData(), user=null, cloud=false, unsubscribers=[], page='dashboard', authMode='login', editing=null, toastTimer;
const recurringLocks=new Set();
let reportYear=String(new Date().getFullYear()),reportAccount='',reportCategory='';
const uid=()=>crypto.randomUUID();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeHttpsUrl=value=>{try{const u=new URL(String(value||''));return u.protocol==='https:'?u.href:'#'}catch{return '#'}};
const money=(n,c='IQD')=>new Intl.NumberFormat('ar-IQ',{maximumFractionDigits:c==='IQD'?0:2}).format(Number(n)||0)+' '+c;
const dateFmt=d=>{const key=normalizeDate(d);return key?new Date(key+'T00:00:00').toLocaleDateString('ar-IQ',{year:'numeric',month:'short',day:'numeric'}):'—'};
const localDateKey=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const today=()=>localDateKey(new Date());
const isScheduledEvent=e=>!e?.status||['scheduled','pending','مجدول'].includes(e.status);
let renderTimer=null;
function scheduleRender(){if(renderTimer)return;renderTimer=setTimeout(()=>{renderTimer=null;render()},30)}
function normalizeDate(value){const raw=String(value||'').trim();if(!raw)return '';if(/^\d{4}-\d{2}-\d{2}$/.test(raw))return raw;const m=raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);if(m){const day=+m[1],month=+m[2],year=+m[3];if(day>0&&day<=31&&month>0&&month<=12)return `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`}const d=new Date(raw);return Number.isNaN(d.getTime())?'':`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`}
function eventDateKey(e){return normalizeDate(e?.date||e?.eventDate||e?.startDate)}
function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3000)}
function saveLocal(){localStorage.setItem(DBKEY,JSON.stringify(data))}
function loadLocal(){try{const x=JSON.parse(localStorage.getItem(DBKEY)||'null');if(x)data={...emptyData(),...x,settings:{...emptyData().settings,...x.settings}}}catch{data=emptyData()}}
function applyTheme(){let t=data.settings.theme||'system';document.body.classList.toggle('dark',t==='dark'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches));document.body.classList.toggle('gradient',t==='gradient');}
function setSync(label,online=false){$('#syncState').classList.toggle('online',online);$('#syncState span').textContent=label;$('#footerMode').textContent=label}
function showAuth(show){$('#authScreen').classList.toggle('hidden',!show);$('#app').classList.toggle('hidden',show)}
function cleanUnsubs(){unsubscribers.forEach(f=>f());unsubscribers=[]}
async function startFirebase(){
  if(!configured){
    loadLocal();cloud=false;setSync('وضع محلي تجريبي');showAuth(false);render();
    console.warn('[MIHWAR] Firebase is not configured. Missing/placeholder fields:',missingFirebaseKeys);
    return;
  }
  try{
    const [{initializeApp},{getAuth,onAuthStateChanged,createUserWithEmailAndPassword,signInWithEmailAndPassword,sendEmailVerification,sendPasswordResetEmail,signOut},{getFirestore,collection,onSnapshot,doc,setDoc,deleteDoc,writeBatch}]=await Promise.all([
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js'),
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js'),
      import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js')
    ]);
    const app=initializeApp(FIREBASE_CONFIG);
    if(APP_CHECK_SITE_KEY){
      try{
        const {initializeAppCheck,ReCaptchaEnterpriseProvider}=await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-check.js');
        initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),isTokenAutoRefreshEnabled:true});
      }catch(e){console.error('[MIHWAR] App Check initialization failed:',e);setSync('السحابة تعمل؛ تحقق App Check مطلوب')}
    }
    const auth=getAuth(app), db=getFirestore(app);
    window.MIH={auth,db,api:{onAuthStateChanged,collection,onSnapshot,doc,setDoc,deleteDoc,writeBatch}};
    $('#authForm').onsubmit=async e=>{
      e.preventDefault();
      const email=$('#authEmail').value.trim(),password=$('#authPassword').value;
      $('#authSubmit').disabled=true;$('#authMessage').textContent='جارٍ تنفيذ الطلب…';
      try{
        if(authMode==='signup'){
          const cred=await createUserWithEmailAndPassword(auth,email,password);
          await sendEmailVerification(cred.user);
          await signOut(auth);
          $('#authMessage').textContent='تم إنشاء الحساب وإرسال رسالة تحقق إلى بريدك. افتح الرسالة ثم سجّل الدخول.';
        }else{
          const cred=await signInWithEmailAndPassword(auth,email,password);
          if(!cred.user.emailVerified){await signOut(auth);$('#authMessage').textContent='يرجى تأكيد بريدك الإلكتروني من رسالة التحقق قبل تسجيل الدخول.'}
          else $('#authMessage').textContent='تم تسجيل الدخول؛ جارٍ تحميل بياناتك…';
        }
      }catch(err){console.error('[MIHWAR] Authentication error:',err);$('#authMessage').textContent=authError(err.code)+' ('+(err.code||'unknown')+')'}
      finally{$('#authSubmit').disabled=false}
    };
    $('#resetPassword').onclick=async()=>{
      const email=$('#authEmail').value.trim();if(!email)return toast('أدخل البريد الإلكتروني أولاً');
      try{await sendPasswordResetEmail(auth,email);toast('تم إرسال رابط إعادة تعيين كلمة المرور')}
      catch(e){console.error(e);toast(authError(e.code))}
    };
    $('#logoutBtn').onclick=async()=>{try{await signOut(auth)}catch(e){console.error(e);toast('تعذر تسجيل الخروج')}};
    onAuthStateChanged(auth, u=>{
      if(u&&!u.emailVerified){signOut(auth);return}
      user=u;cleanUnsubs();
      if(!u){cloud=false;data=emptyData();page='dashboard';showAuth(true);setSync('غير مسجل الدخول');return}
      showAuth(false);cloud=true;data=emptyData();setSync('جارٍ تحميل بيانات السحابة…');
      const cols=['transactions','accounts','events','tasks','apps','notes','projects','settings'];
      const loaded=new Set();let failed=false;
      for(const c of cols){
        const ref=collection(db,'users',u.uid,c);
        const unsub=onSnapshot(ref,snap=>{
          if(c==='settings'){
            const settingsDoc=snap.docs.find(d=>d.id==='main')?.data();
            if(settingsDoc)data.settings={...data.settings,...settingsDoc};
          }else data[c]=snap.docs.map(d=>({id:d.id,...d.data()}));
          loaded.add(c);applyTheme();scheduleRender();if(c==='events')scheduleEventNotifications();
          if(!failed&&loaded.size===cols.length)setSync('متصل ومتزامن',true);
        },err=>{
          failed=true;console.error('[MIHWAR] Firestore listener error for '+c+':',err);
          setSync('تعذر تحميل بيانات السحابة');
          toast('فشل تحميل '+c+': '+(err.code||err.message||'تحقق من قواعد Firestore'));
        });
        unsubscribers.push(unsub);
      }
      $('#userLabel').textContent=u.email||'حسابي';
      $('#userAvatar').textContent=(u.email||'م').slice(0,1).toUpperCase();
    },err=>{
      console.error('[MIHWAR] Auth state error:',err);cloud=false;showAuth(true);setSync('خطأ في المصادقة');
      $('#authMessage').textContent='تعذر التحقق من حالة الحساب: '+(err.code||err.message||'خطأ غير معروف');
    });
  }catch(e){
    console.error('[MIHWAR] Firebase startup error:',e);cloud=false;showAuth(true);setSync('تعذر تهيئة Firebase');
    $('#authMessage').textContent='تعذر تشغيل Firebase: '+(e.code||e.message||String(e))+' — راجع إعدادات config.js والنطاق المصرح به واتصال الإنترنت.';
  }
}
function authError(code){return ({
  'auth/email-already-in-use':'البريد مستخدم مسبقاً','auth/invalid-email':'البريد الإلكتروني غير صحيح',
  'auth/weak-password':'كلمة المرور ضعيفة؛ استخدم 8 أحرف على الأقل','auth/invalid-credential':'بيانات الدخول غير صحيحة',
  'auth/too-many-requests':'محاولات كثيرة؛ حاول لاحقاً','auth/network-request-failed':'تحقق من اتصال الإنترنت',
  'auth/operation-not-allowed':'لم يتم تفعيل Email/Password في Firebase Authentication',
  'auth/api-key-not-valid.-please-pass-a-valid-api-key.':'مفتاح API غير صحيح؛ راجع config.js',
  'auth/unauthorized-domain':'نطاق GitHub Pages غير مضاف إلى Authorized domains',
  'auth/app-not-authorized':'هذا التطبيق أو النطاق غير مخول لاستخدام مشروع Firebase',
  'auth/invalid-api-key':'مفتاح Firebase API غير صحيح',
  'auth/user-not-found':'لا يوجد حساب بهذا البريد','auth/wrong-password':'كلمة المرور غير صحيحة'
})[code]||'تعذر إتمام العملية؛ راجع رمز الخطأ وإعدادات Firebase'}
function convertCurrency(amount,from,to){
  const n=Number(amount)||0,rate=Number(data.settings.usdRate);
  if(from===to)return n;
  if(!Number.isFinite(rate)||rate<=0)throw new Error('سعر الصرف غير صالح؛ أدخل سعر الدولار بالدينار أولاً');
  return from==='USD'?n*rate:n/rate;
}
async function writeFinancialTransaction(tx,accountUpdates=[]){
  tx.updatedAt=new Date().toISOString();
  if(cloud&&user){
    const {db,api}=window.MIH,batch=api.writeBatch(db);
    const {id,...body}=tx;batch.set(api.doc(db,'users',user.uid,'transactions',id),body,{merge:true});
    for(const a of accountUpdates){const {id:aid,...abody}=a;batch.set(api.doc(db,'users',user.uid,'accounts',aid),{...abody,updatedAt:tx.updatedAt},{merge:true})}
    await batch.commit();
  }else{
    const ti=data.transactions.findIndex(x=>x.id===tx.id);if(ti<0)data.transactions.unshift(tx);else data.transactions[ti]=tx;
    for(const a of accountUpdates){const ai=data.accounts.findIndex(x=>x.id===a.id);if(ai<0)data.accounts.unshift(a);else data.accounts[ai]=a}
    saveLocal();render();
  }
}

function transactionAccountEffects(tx,sign=1,map=new Map()){
  const add=(id,delta)=>{if(!id)return;const a=data.accounts.find(x=>x.id===id);if(!a)return;const prev=map.get(id)??Number(a.balance||0);map.set(id,prev+delta)};
  const amount=Number(tx.amount)||0,cur=tx.currency||'IQD';
  if(tx.type==='income'&&tx.accountId){const a=data.accounts.find(x=>x.id===tx.accountId);add(tx.accountId,sign*convertCurrency(amount,cur,a?.currency||cur))}
  if(tx.type==='expense'&&tx.accountId){const a=data.accounts.find(x=>x.id===tx.accountId);add(tx.accountId,-sign*convertCurrency(amount,cur,a?.currency||cur))}
  if(tx.type==='transfer'){
    const from=data.accounts.find(x=>x.id===tx.accountId),to=data.accounts.find(x=>x.id===tx.transferTo);
    if(from)add(from.id,-sign*convertCurrency(amount,cur,from.currency||cur));
    if(to){const target=tx.targetAmount!==undefined?Number(tx.targetAmount):convertCurrency(amount,cur,to.currency||cur);add(to.id,sign*target)}
  }
  return map;
}
async function editTransactionForm(tx){
  const isTransfer=tx.type==='transfer';
  const fields=isTransfer?[
    {name:'accountId',label:'من الحساب',type:'select',options:data.accounts.map(a=>({value:a.id,label:a.name+' · '+a.currency}))},
    {name:'transferTo',label:'إلى الحساب',type:'select',options:data.accounts.map(a=>({value:a.id,label:a.name+' · '+a.currency}))},
    {name:'amount',label:'المبلغ',type:'number',min:0.01,step:'0.01',required:true},
    {name:'date',label:'التاريخ',type:'date'}, {name:'memo',label:'ملاحظات',type:'textarea',full:true}
  ]:[
    {name:'title',label:'البيان',required:true},
    {name:'amount',label:'المبلغ',type:'number',min:0.01,step:'0.01',required:true},
    {name:'currency',label:'العملة',type:'select',options:[{value:'IQD',label:'دينار عراقي'},{value:'USD',label:'دولار أمريكي'}]},
    {name:'category',label:'الفئة',type:'select',options:[...new Set(['المنزل','الطعام','النقل','الصحة','التعليم','الاتصالات','الترفيه','التسوق','فواتير','راتب','أرباح','أخرى',...data.transactions.map(t=>t.category).filter(Boolean)])].map(x=>({value:x,label:x}))}, {name:'date',label:'التاريخ',type:'date'},
    {name:'accountId',label:'الحساب',type:'select',options:[{value:'',label:'غير محدد'},...data.accounts.map(a=>({value:a.id,label:a.name+' · '+a.currency}))]},
    {name:'memo',label:'ملاحظات',type:'textarea',full:true}
  ];
  openForm('تعديل الحركة المالية',fields,tx,async v=>{
    if(!(Number(v.amount)>0))throw Error('يجب أن يكون المبلغ أكبر من صفر');
    const updated={...tx,...v,amount:Number(v.amount),id:tx.id,type:tx.type};
    if(isTransfer){
      if(v.accountId===v.transferTo)throw Error('اختر حسابين مختلفين');
      const from=data.accounts.find(a=>a.id===v.accountId),to=data.accounts.find(a=>a.id===v.transferTo);
      if(!from||!to)throw Error('الحساب المحدد غير موجود');
      updated.currency=from.currency||'IQD';updated.targetCurrency=to.currency||'IQD';
      updated.targetAmount=convertCurrency(updated.amount,updated.currency,updated.targetCurrency);
      updated.title='تحويل: '+from.name+' ← '+to.name;updated.category='تحويل';
    }
    const effects=transactionAccountEffects(tx,-1);
    transactionAccountEffects(updated,1,effects);
    const updates=[...effects.entries()].map(([id,balance])=>({...data.accounts.find(a=>a.id===id),balance}));
    await writeFinancialTransaction(updated,updates);
  });
}
async function put(col,item){item.updatedAt=new Date().toISOString();if(cloud&&user){const {db,api}=window.MIH;const {id,...body}=item;await api.setDoc(api.doc(db,'users',user.uid,col,id),body,{merge:true})}else{const i=data[col].findIndex(x=>x.id===item.id);if(i<0)data[col].unshift(item);else data[col][i]=item;saveLocal()}if(!cloud)render()}
async function remove(col,id){
  const old=data[col].find(x=>x.id===id);
  if(col==='accounts'&&data.transactions.some(t=>t.accountId===id||t.transferTo===id))throw new Error('لا يمكن حذف حساب مرتبط بحركات مالية؛ احذف أو انقل الحركات أولاً');
  if(col==='transactions'&&old){
    const effects=transactionAccountEffects(old,-1);
    const updates=[...effects.entries()].map(([aid,balance])=>({...data.accounts.find(a=>a.id===aid),balance,updatedAt:new Date().toISOString()}));
    if(cloud&&user){
      const {db,api}=window.MIH,batch=api.writeBatch(db);
      batch.delete(api.doc(db,'users',user.uid,'transactions',id));
      for(const a of updates){const {id:aid,...body}=a;batch.set(api.doc(db,'users',user.uid,'accounts',aid),body,{merge:true})}
      await batch.commit();
    }else{
      data.transactions=data.transactions.filter(x=>x.id!==id);
      for(const a of updates){const i=data.accounts.findIndex(x=>x.id===a.id);if(i>=0)data.accounts[i]=a}
      saveLocal();render();
    }
    return;
  }
  if(cloud&&user){const {db,api}=window.MIH;await api.deleteDoc(api.doc(db,'users',user.uid,col,id))}
  else{data[col]=data[col].filter(x=>x.id!==id);saveLocal();render()}
}
async function saveSettings(patch){data.settings={...data.settings,...patch};if(cloud&&user){const {db,api}=window.MIH;await api.setDoc(api.doc(db,'users',user.uid,'settings','main'),data.settings,{merge:true})}else saveLocal();applyTheme();render()}
function closeSidebar(){const sidebar=$('.sidebar');sidebar.classList.remove('open');$('#menuBtn').setAttribute('aria-expanded','false');$('#sidebarBackdrop')?.classList.remove('visible')}
function nav(p){page=p;$$('.nav-item[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===p));$('#pageTitle').textContent=({dashboard:'لوحة التحكم',agenda:'الأجندة والمواعيد',finance:'الإدارة المالية',accounts:'البنوك والبطاقات',reports:'التقارير والتحليلات',work:'الأعمال والمشاريع',apps:'تطبيقاتي',notes:'الملاحظات',settings:'الإعدادات والحماية'})[p];closeSidebar();render()}
function openForm(title,fields,initial={},onSave){
  const dialog=$('#itemDialog'),form=$('#itemForm'),save=$('#saveItem');
  editing={onSave};$('#dialogTitle').textContent=title;save.disabled=false;save.textContent='حفظ';
  $('#dialogFields').innerHTML=fields.map(f=>{
    const v=initial[f.name]??f.value??'';
    const common=`name="${esc(f.name)}" ${f.required?'required':''}`;
    const input=f.type==='select'?`<select ${common}>${f.options.map(o=>`<option value="${esc(o.value)}" ${String(v)===String(o.value)?'selected':''}>${esc(o.label)}</option>`).join('')}</select>`:
      f.type==='textarea'?`<textarea ${common}>${esc(v)}</textarea>`:
      `<input ${common} type="${esc(f.type||'text')}" value="${esc(v)}" ${f.step?`step="${esc(f.step)}"`:''} ${f.min!==undefined?`min="${esc(f.min)}"`:''} ${f.max!==undefined?`max="${esc(f.max)}"`:''} ${f.maxLength?`maxlength="${esc(f.maxLength)}"`:''} ${f.placeholder?`placeholder="${esc(f.placeholder)}"`:''}>`;
    return `<label class="${f.full?'full':''}">${esc(f.label)}${input}</label>`;
  }).join('');
  const kindControl=form.querySelector('[name="kind"]');
  if(kindControl){const syncAppFields=()=>{const android=kindControl.value==='android';const pkg=form.querySelector('[name="packageName"]')?.closest('label');const url=form.querySelector('[name="url"]')?.closest('label');if(pkg)pkg.hidden=!android;if(url)url.hidden=android};kindControl.addEventListener('change',syncAppFields);syncAppFields()}
  if(!dialog.open)dialog.showModal();
  form.onsubmit=async e=>{
    e.preventDefault();if(!editing?.onSave||save.disabled)return;
    const obj=Object.fromEntries(new FormData(form).entries());
    for(const f of fields)if(f.type==='number')obj[f.name]=Number(obj[f.name]||0);
    save.disabled=true;save.textContent='جارٍ الحفظ…';
    try{await editing.onSave(obj);dialog.close('saved');toast('تم الحفظ بنجاح')}
    catch(err){console.error('[MIHWAR] Save failed:',err);toast(err.message||'تعذر الحفظ؛ تحقق من الاتصال والصلاحيات')}
    finally{if(dialog.open){save.disabled=false;save.textContent='حفظ'}}
  };
}
function closeItemDialog(){const d=$('#itemDialog');if(d.open)d.close('cancel');editing=null;$('#itemForm').reset();$('#saveItem').disabled=false;$('#saveItem').textContent='حفظ'}

function addButton(text,fn){return `<button class="primary" data-action="${text}" id="addMain">＋ ${text}</button>`}
function empty(msg='لا توجد سجلات حتى الآن'){return `<div class="empty">${msg}</div>`}
function cardStat(label,value,note,icon){return `<div class="card"><div class="stat-label">${icon||'◈'} ${label}</div><div class="stat-value">${value}</div><div class="stat-note">${note||''}</div></div>`}
function txTotals(period='month'){const now=new Date(),key=period==='year'?String(now.getFullYear()):`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;return data.transactions.filter(t=>String(t.date||'').startsWith(key)).reduce((a,t)=>{const v=toBase(t.amount,t.currency);if(t.type==='income')a.income+=v;else if(t.type==='expense')a.expense+=v;return a},{income:0,expense:0})}
function baseCurrency(){return data.settings.baseCurrency==='USD'?'USD':'IQD'}
function toBase(amount,currency){const cur=currency||baseCurrency();return convertCurrency(Number(amount)||0,cur,baseCurrency())}
function fmtBase(v){const base=baseCurrency(),mode=data.settings.displayCurrency||'both',num=Number(v)||0;if(mode==='IQD')return money(convertCurrency(num,base,'IQD'),'IQD');if(mode==='USD')return money(convertCurrency(num,base,'USD'),'USD');const other=base==='IQD'?'USD':'IQD';return `${money(num,base)} · ${money(convertCurrency(num,base,other),other)}`}
function monthTx(){const k=today().slice(0,7);return data.transactions.filter(t=>(t.date||'').startsWith(k))}
function globalSearchItems(q){
  const term=q.trim().toLocaleLowerCase('ar');if(term.length<2)return [];
  const groups=[
    ['transactions','finance',data.transactions,x=>[x.title,x.category,x.memo,x.date,x.amount]],
    ['accounts','accounts',data.accounts,x=>[x.name,x.bank,x.type,x.last4]],
    ['events','agenda',data.events,x=>[x.title,x.place,x.category,x.details,x.date]],
    ['tasks','agenda',data.tasks,x=>[x.title,x.details,x.date,x.priority]],
    ['projects','work',data.projects,x=>[x.title,x.description,x.status]],
    ['apps','apps',data.apps,x=>[x.name,x.category,x.packageName,x.url]],
    ['notes','notes',data.notes,x=>[x.title,x.body]]
  ];
  const out=[];for(const [kind,target,items,fields] of groups)for(const item of items){
    if(fields(item).some(v=>String(v??'').toLocaleLowerCase('ar').includes(term)))out.push({kind,target,item});
    if(out.length>=30)return out;
  }return out;
}
function showGlobalSearch(q){const box=$('#globalSearchResults');if(!box)return;const term=q.trim();if(term.length<2){box.classList.remove('visible');box.innerHTML='';return}
  const found=globalSearchItems(term);box.innerHTML=found.length?found.map(({kind,target,item})=>{const title=item.title||item.name||'سجل';const sub=kind==='transactions'?`${item.category||'حركة'} · ${dateFmt(item.date)}`:kind==='events'?`${dateFmt(item.date)} · ${item.time||''}`:kind==='tasks'?`مهمة · ${dateFmt(item.date)}`:kind==='projects'?`مشروع · ${item.status||''}`:kind==='accounts'?`حساب · ${item.bank||item.type||''}`:kind==='apps'?'تطبيق': 'ملاحظة';return `<button class="search-result" data-search-page="${target}"><b>${esc(title)}</b><small>${esc(sub)}</small></button>`}).join(''):'<div class="search-empty">لا توجد نتائج مطابقة</div>';
  box.classList.add('visible');
}
function render(){if($('#app').classList.contains('hidden'))return;applyTheme();$('#todayLabel').textContent=new Date().toLocaleDateString('ar-IQ',{weekday:'long',year:'numeric',month:'long',day:'numeric'});const views={dashboard:dashboardPage,agenda:agendaPage,finance:financePage,accounts:accountsPage,reports:reportsPage,work:workPage,apps:appsPage,notes:notesPage,settings:settingsPage};$('#pageContent').innerHTML=(views[page]||dashboardPage)();bindPage()}
function dashboardPage(){
 const m=txTotals(),bal=data.accounts.reduce((s,a)=>s+toBase(a.balance,a.currency),0),upcoming=data.events.filter(e=>eventDateKey(e)>=today()&&isScheduledEvent(e)).sort((a,b)=>eventDateKey(a).localeCompare(eventDateKey(b))||(a.time||'').localeCompare(b.time||'')).slice(0,6),tasks=data.tasks.filter(t=>!t.done).slice(0,4),hidden=data.settings.dashboardHidden||[];
 const monthKeys=Array.from({length:6},(_,i)=>{const d=new Date();d.setMonth(d.getMonth()-(5-i));return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`});
 const chart=monthKeys.map(k=>{const r=data.transactions.filter(t=>(t.date||'').startsWith(k));return {k,income:r.filter(t=>t.type==='income').reduce((a,t)=>a+toBase(t.amount,t.currency),0),expense:r.filter(t=>t.type==='expense').reduce((a,t)=>a+toBase(t.amount,t.currency),0)}}),max=Math.max(1,...chart.flatMap(x=>[x.income,x.expense]));
 const widget=(id,html)=>hidden.includes(id)?'':html;
 return `<div class="welcome"><div><h3>مركز قيادة مِحور</h3><p>صورة موحدة لأموالك ومواعيدك ومشاريعك.</p></div><div class="date-pill">${dateFmt(today())}</div></div>
 <div class="section-head"><h3>المؤشرات الرئيسية</h3><button class="secondary" id="customDashboard">تخصيص البطاقات</button></div>
 ${widget('kpis',`<div class="stats">${cardStat('دخل هذا الشهر',fmtBase(m.income),'محوّل للعملة الأساسية','↗')}${cardStat('مصروفات هذا الشهر',fmtBase(m.expense),'محوّلة للعملة الأساسية','↘')}${cardStat('صافي الشهر',fmtBase(m.income-m.expense),'الدخل ناقص المصروفات','◉')}${cardStat('أرصدة الحسابات',fmtBase(bal),'إجمالي الحسابات المسجلة','▤')}</div>`)}
 ${widget('chart',`<div class="panel"><h3>اتجاه الدخل والمصروفات · آخر 6 أشهر</h3><div class="trend-chart">${chart.map(x=>`<div class="trend-col"><div class="trend-bars"><i class="income" style="height:${x.income/max*100}%" title="دخل ${fmtBase(x.income)}"></i><i class="expense" style="height:${x.expense/max*100}%" title="مصروف ${fmtBase(x.expense)}"></i></div><small>${x.k.slice(5)}</small></div>`).join('')}</div><div class="chart-legend"><span><i class="income"></i> الدخل</span><span><i class="expense"></i> المصروفات</span></div></div>`)}
 <div class="grid-2">${widget('events',`<div class="panel"><div class="section-head"><h3>المواعيد القادمة</h3><button class="link-btn" data-go="agenda">عرض الكل ←</button></div>${upcoming.length?`<div class="list">${upcoming.map(e=>`<div class="list-row"><div><b>${esc(e.title)}</b><small>${dateFmt(e.date)} · ${esc(e.time||'دون وقت')}</small></div><span class="badge">${esc(e.category||'موعد')}</span></div>`).join('')}</div>`:empty('لا توجد مواعيد قادمة')}</div>`)}${widget('tasks',`<div class="panel"><div class="section-head"><h3>المهام المفتوحة</h3><button class="link-btn" data-go="agenda">إدارة المهام ←</button></div>${tasks.length?`<div class="list">${tasks.map(t=>`<div class="list-row"><div><b>${esc(t.title)}</b><small>${dateFmt(t.date)} · ${esc(t.priority||'عادية')}</small></div><span class="badge">مفتوحة</span></div>`).join('')}</div>`:empty('لا توجد مهام مفتوحة')}</div>`)}</div>
 ${widget('projects',`<div class="grid-2 dashboard-insights"><div class="panel"><h3>مؤشرات المشاريع</h3>${data.projects.length?data.projects.slice(0,5).map(p=>`<div class="bar-row"><span>${esc(p.title)}</span><div class="bar"><i style="width:${Math.min(100,Math.max(0,Number(p.progress)||0))}%"></i></div><b>${Math.round(Number(p.progress)||0)}%</b></div>`).join(''):empty('لا توجد مشاريع مسجلة')}</div><div class="panel"><h3>ملخص المتابعة</h3><div class="mini-kpis"><div><b>${data.events.filter(e=>isScheduledEvent(e)&&eventDateKey(e)===today()).length}</b><small>مواعيد اليوم</small></div><div><b>${data.tasks.filter(t=>!t.done&&t.date&&t.date<today()).length}</b><small>مهام متأخرة</small></div><div><b>${data.projects.filter(p=>(p.status||'')==='قيد التنفيذ').length}</b><small>مشاريع نشطة</small></div></div></div></div>`)}
 ${widget('transactions',`<div class="section-head"><h3>آخر الحركات المالية</h3><button class="link-btn" data-go="finance">كل الحركات ←</button></div><div class="panel table-wrap">${transactionTable(data.transactions.slice().sort((a,b)=>normalizeDate(b.date).localeCompare(normalizeDate(a.date))).slice(0,5))}</div>`)}
 <div class="section-head"><h3>نظرة مالية سريعة</h3><button class="link-btn" data-go="finance">فتح الإدارة المالية ←</button></div><div class="mini-kpis"><div><b>${(data.settings.debts||[]).length}</b><small>التزامات مسجلة</small></div><div><b>${(data.settings.savingsGoals||[]).length}</b><small>أهداف ادخار</small></div><div><b>${(data.settings.recurring||[]).length}</b><small>معاملات متكررة</small></div></div>`
}
function transactionTable(rows){return rows.length?`<table class="data-table"><thead><tr><th>البيان</th><th>الفئة</th><th>التاريخ</th><th>المبلغ</th><th>الإجراءات</th></tr></thead><tbody>${rows.map(t=>`<tr><td>${esc(t.title)}</td><td>${esc(t.category||'—')}</td><td>${dateFmt(t.date)}</td><td class="${t.type==='income'||t.type==='transfer'?'amount-positive':'amount-negative'}">${t.type==='income'?'+':t.type==='transfer'?'⇄':'−'} ${money(t.amount,t.currency)}</td><td><button class="link-btn" data-edit-tx="${esc(t.id)}">تعديل</button> <button class="link-btn" data-delete="transactions" data-id="${esc(t.id)}">حذف</button></td></tr>`).join('')}</tbody></table>`:empty('لا توجد حركات مالية')}

function eventStatusLabel(e){return ({completed:'مكتمل',incomplete:'غير مكتمل',scheduled:'مجدول'})[e.status||'scheduled']||'مجدول'}
function agendaPage(){const events=data.events.slice().sort((a,b)=>eventDateKey(a).localeCompare(eventDateKey(b))||(a.time||'').localeCompare(b.time||'')),tasks=data.tasks.slice().sort((a,b)=>normalizeDate(a.date).localeCompare(normalizeDate(b.date)));return `<div class="section-head"><div><h3>المواعيد والأحداث</h3><p class="tiny muted">تابع حالة كل موعد وأعد جدولته عند الحاجة.</p></div><div class="toolbar"><button class="secondary" id="enableNotifications">تفعيل إشعارات الهاتف</button><button class="primary" id="addEvent">＋ إضافة موعد</button></div></div><div class="security-box"><b>حالة الإشعارات</b><p id="notificationStatus">${'Notification' in window?(Notification.permission==='granted'?'إشعارات الهاتف مفعّلة على هذا المتصفح.':Notification.permission==='denied'?'الإشعارات محظورة من إعدادات المتصفح.':'لم تمنح إذن الإشعارات بعد.'):'هذا المتصفح لا يدعم إشعارات الويب.'} تظهر التنبيهات داخل التطبيق عند تشغيله؛ وصولها بعد إغلاقه بالكامل يتطلب إعداد خدمة Push خلفية.</p></div><div class="panel table-wrap">${events.length?`<table class="data-table"><thead><tr><th>الموعد</th><th>التاريخ والوقت</th><th>التنبيه</th><th>الحالة</th><th>الإجراءات</th></tr></thead><tbody>${events.map(e=>`<tr><td><b>${esc(e.title)}</b><small>${esc(e.place||'')}</small></td><td>${dateFmt(e.date)} · ${esc(e.time||'09:00')}</td><td>${Number(e.reminderMinutes||0)?'قبل '+Number(e.reminderMinutes)+' دقيقة':'عند الموعد'}</td><td><span class="badge">${eventStatusLabel(e)}</span></td><td><div class="toolbar"><button class="link-btn" data-edit-event="${esc(e.id)}">تعديل / إعادة جدولة</button><button class="link-btn" data-event-status="completed" data-id="${esc(e.id)}">مكتمل</button><button class="link-btn" data-event-status="incomplete" data-id="${esc(e.id)}">غير مكتمل</button><button class="link-btn" data-delete="events" data-id="${esc(e.id)}">حذف</button></div></td></tr>`).join('')}</tbody></table>`:empty('أضف مواعيدك واجتماعاتك هنا')}</div><div class="section-head"><h3>قائمة المهام</h3><button class="primary" id="addTask">＋ مهمة جديدة</button></div><div class="panel">${tasks.length?`<div class="list">${tasks.map(t=>`<div class="list-row"><div><b>${esc(t.title)}</b><small>${dateFmt(t.date)} · الأولوية: ${esc(t.priority||'عادية')}</small></div><div class="toolbar"><button class="secondary" data-done="${esc(t.id)}">${t.done?'إعادة فتح':'إنجاز'}</button><button class="link-btn" data-edit-task="${esc(t.id)}">تعديل</button><button class="link-btn" data-delete="tasks" data-id="${esc(t.id)}">حذف</button></div></div>`).join('')}</div>`:empty('لا توجد مهام')}</div>`}

function financePage(){const rows=monthTx(),tot=txTotals(),budget=data.settings.budget||{},cats={};rows.filter(t=>t.type==='expense').forEach(t=>cats[t.category||'أخرى']=(cats[t.category||'أخرى']||0)+toBase(t.amount,t.currency));const total=Object.values(cats).reduce((a,b)=>a+b,0),rec=data.settings.recurring||[],debts=data.settings.debts||[],goals=data.settings.savingsGoals||[];return `<div class="stats">${cardStat('الدخل الشهري',fmtBase(tot.income),'كل مصادر الدخل')}${cardStat('المصروف الشهري',fmtBase(tot.expense),'جميع الفئات')}${cardStat('المتبقي',fmtBase(tot.income-tot.expense),'صافي الحركة')}${cardStat('عدد العمليات',rows.length,'خلال الشهر الحالي')}</div>
 <div class="section-head"><h3>الحركات المالية</h3><div class="toolbar"><button class="secondary manage-budget">⚑ الميزانيات</button><button class="secondary" id="addIncome">＋ دخل</button><button class="primary" id="addExpense">＋ مصروف</button><button class="secondary" id="addTransfer">⇄ تحويل بين الحسابات</button></div></div><div class="panel table-wrap">${transactionTable(data.transactions.slice().sort((a,b)=>normalizeDate(b.date).localeCompare(normalizeDate(a.date))))}</div>
 <div class="grid-2"><div class="panel"><h3>توزيع مصروفات الشهر</h3>${total?Object.entries(cats).sort((a,b)=>b[1]-a[1]).map(([c,v])=>`<div class="bar-row"><span>${esc(c)}</span><div class="bar"><i style="width:${Math.round(v/total*100)}%"></i></div><b>${Math.round(v/total*100)}%</b></div>`).join(''):empty('سجّل مصروفات لعرض النسب')}</div><div class="panel"><h3>ميزانية الفئات</h3>${Object.entries(budget).length?Object.entries(budget).map(([c,v])=>{const pct=v>0?Math.round((cats[c]||0)/v*100):0;return `<div class="budget-item"><div class="bar-row"><span>${esc(c)}</span><div class="bar"><i class="${pct>=100?'over-budget':''}" style="width:${Math.min(100,pct)}%"></i></div><b>${pct}%</b></div><div class="budget-actions"><button class="link-btn" data-edit-budget="${esc(c)}">تعديل</button><button class="link-btn" data-delete-budget="${esc(c)}">حذف</button></div></div>`}).join(''):empty('لم تُحدد ميزانيات بعد')}<button class="secondary manage-budget">إدارة الميزانيات</button></div></div>
 <div class="section-head"><h3>الأدوات المالية المتقدمة</h3><div class="toolbar"><button class="secondary" id="addRecurring">＋ معاملة متكررة</button><button class="secondary" id="addDebt">＋ دين / مستحق</button><button class="secondary" id="addSaving">＋ هدف ادخار</button></div></div>
 <div class="grid-2"><div class="panel"><h3>المعاملات المتكررة</h3>${rec.length?rec.map(r=>`<div class="list-row"><div><b>${esc(r.title)}</b><small>${esc(r.type==='income'?'دخل':'مصروف')} · ${money(r.amount,r.currency)} · ${esc(r.frequency||'شهري')}</small></div><div class="toolbar"><button class="link-btn" data-edit-recurring="${esc(r.id)}">تعديل</button><button class="link-btn" data-generate-recurring="${esc(r.id)}">تسجيل المستحق</button><button class="link-btn" data-delete-setting="recurring" data-id="${esc(r.id)}">حذف</button></div></div>`).join(''):empty('لا توجد معاملات متكررة')}</div>
 <div class="panel"><h3>الديون والمستحقات</h3>${debts.length?debts.map(d=>`<div class="list-row"><div><b>${esc(d.title)}</b><small>${esc(d.direction==='owedToMe'?'مستحق لي':'مستحق علي')} · ${money(d.amount,d.currency)} ${d.dueDate?'· '+dateFmt(d.dueDate):''}</small></div><div class="toolbar"><button class="link-btn" data-edit-debt="${esc(d.id)}">تعديل</button><button class="link-btn" data-delete-setting="debts" data-id="${esc(d.id)}">حذف</button></div></div>`).join(''):empty('لا توجد ديون مسجلة')}</div></div>
 <div class="panel" style="margin-top:14px"><h3>أهداف الادخار</h3>${goals.length?goals.map(g=>{const pct=g.target>0?Math.min(100,Number(g.saved||0)/Number(g.target)*100):0;return `<div class="saving-row"><div class="list-row"><div><b>${esc(g.title)}</b><small>${money(g.saved,g.currency)} من ${money(g.target,g.currency)}</small></div><b>${Math.round(pct)}%</b></div><div class="bar"><i style="width:${pct}%"></i></div><button class="link-btn" data-edit-saving="${esc(g.id)}">تعديل</button> <button class="link-btn" data-add-saving="${esc(g.id)}">إضافة مبلغ مدخر</button> <button class="link-btn" data-delete-setting="savingsGoals" data-id="${esc(g.id)}">حذف</button></div>`}).join(''):empty('لم تُنشأ أهداف ادخار بعد')}</div>`}

function accountsPage(){return `<div class="section-head"><h3>الحسابات البنكية والنقدية</h3><button class="primary" id="addAccount">＋ إضافة حساب</button></div><div class="app-grid">${data.accounts.map(a=>`<div class="panel"><span class="badge">${esc(a.type||'حساب')}</span><h3>${esc(a.name)}</h3><div class="stat-value">${money(a.balance,a.currency)}</div><small class="muted">${esc(a.bank||'')} ${a.last4?'· **** '+esc(a.last4):''}</small><div class="toolbar" style="margin-top:12px"><button class="link-btn" data-edit-account="${esc(a.id)}">تعديل</button><button class="link-btn" data-delete="accounts" data-id="${esc(a.id)}">حذف</button></div></div>`).join('')||empty('أضف حساباتك البنكية أو النقدية')} </div><div class="security-box"><b>تنبيه أمني للبطاقات</b><p>يسمح بتسجيل اسم البطاقة وآخر أربعة أرقام وتاريخ الانتهاء. لا تدخل رقم البطاقة كاملاً أو CVV أو الرقم السري في التطبيق.</p><p>تعديل الرصيد يغيّر الرصيد الحالي مباشرة، ولا يعيد كتابة الحركات المالية التاريخية.</p></div>`}

function reportsPage(){
 const years=[...new Set([String(new Date().getFullYear()),...data.transactions.map(t=>(t.date||'').slice(0,4)).filter(Boolean)])].sort().reverse(),accounts=data.accounts,categories=[...new Set(data.transactions.map(t=>t.category||'أخرى').filter(Boolean))];
 const filtered=data.transactions.filter(t=>(t.date||'').startsWith(reportYear)&&(!reportAccount||t.accountId===reportAccount)&&(!reportCategory||(t.category||'أخرى')===reportCategory));
 const vals=Array.from({length:12},(_,i)=>{const m=String(i+1).padStart(2,'0'),r=filtered.filter(t=>(t.date||'').startsWith(`${reportYear}-${m}`));return {m,income:r.filter(t=>t.type==='income').reduce((s,t)=>s+toBase(t.amount,t.currency),0),expense:r.filter(t=>t.type==='expense').reduce((s,t)=>s+toBase(t.amount,t.currency),0)}}),max=Math.max(1,...vals.flatMap(v=>[v.income,v.expense]));
 return `<div class="section-head"><h3>التقارير والتحليلات</h3><div class="toolbar"><button class="secondary" id="exportCsv">تصدير الحركات CSV</button><button class="secondary" id="exportReportCsv">تصدير التقرير السنوي</button></div></div>
 <div class="panel report-filters"><label>السنة<select id="reportYear">${years.map(y=>`<option value="${esc(y)}" ${y===reportYear?'selected':''}>${esc(y)}</option>`).join('')}</select></label><label>الحساب<select id="reportAccount"><option value="">كل الحسابات</option>${accounts.map(a=>`<option value="${esc(a.id)}" ${a.id===reportAccount?'selected':''}>${esc(a.name)}</option>`).join('')}</select></label><label>الفئة<select id="reportCategory"><option value="">كل الفئات</option>${categories.map(c=>`<option value="${esc(c)}" ${c===reportCategory?'selected':''}>${esc(c)}</option>`).join('')}</select></label></div>
 <div class="panel"><h3>الدخل والمصروفات شهرياً · ${esc(baseCurrency())}</h3>${vals.map(v=>`<div class="bar-row" style="grid-template-columns:45px 1fr 90px"><span>${v.m}</span><div><div class="bar" style="margin-bottom:4px"><i style="width:${v.income/max*100}%"></i></div><div class="bar"><i style="width:${v.expense/max*100}%;background:#c98264"></i></div></div><small>${Math.round(v.income-v.expense).toLocaleString('ar-IQ')}</small></div>`).join('')}<div class="tiny muted">الأخضر: الدخل · البرتقالي: المصروفات. النتائج تتأثر بالفلاتر أعلاه.</div></div>
 <div class="section-head"><h3>ملخص الفترة المحددة · ${esc(reportYear)}</h3></div><div class="stats">${cardStat('إجمالي الدخل',fmtBase(vals.reduce((s,v)=>s+v.income,0)),'حسب الفلاتر')}${cardStat('إجمالي المصروفات',fmtBase(vals.reduce((s,v)=>s+v.expense,0)),'حسب الفلاتر')}${cardStat('صافي الفترة',fmtBase(vals.reduce((s,v)=>s+v.income-v.expense,0)),'دخل ناقص مصروف')}${cardStat('عدد الحركات',filtered.length,'ضمن الفلاتر')}</div>`
}
function workPage(){return `<div class="section-head"><h3>المشاريع والأعمال</h3><button class="primary" id="addProject">＋ مشروع</button></div><div class="app-grid">${data.projects.map(p=>`<div class="panel"><span class="badge">${esc(p.status||'قيد التنفيذ')}</span><h3>${esc(p.title)}</h3><p class="tiny muted">${esc(p.description||'')}</p><div class="progress"><i style="width:${Math.min(100,Math.max(0,p.progress||0))}%"></i></div><small class="muted">الإنجاز ${p.progress||0}%</small><small class="muted" style="display:block;margin-top:7px">الفترة: ${dateFmt(p.startDate)} — ${dateFmt(p.endDate)}</small><div class="toolbar" style="margin-top:10px"><button class="link-btn" data-edit-project="${esc(p.id)}">تعديل المشروع</button><button class="link-btn" data-delete="projects" data-id="${esc(p.id)}">حذف</button></div></div>`).join('')||empty('أضف مشاريعك لمتابعة تقدمها')}</div>`}

function appsPage(){return `<div class="section-head"><div><h3>مركز تطبيقاتك</h3><p class="tiny muted">سجّل تطبيقات Android المثبتة لديك أو أضف روابط ويب.</p></div><button class="primary" id="addApp">＋ إضافة تطبيق</button></div><div class="app-grid">${data.apps.map(a=>{
  const android=a.kind==='android'||!!a.packageName;
  const pkg=String(a.packageName||'');const validPkg=/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(pkg);
  const play=validPkg?`https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`:'#';
  const intent=validPkg?`intent://#Intent;scheme=android-app;package=${pkg};action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;end`:play;
  const launch=android?(/Android/i.test(navigator.userAgent)?intent:play):safeHttpsUrl(a.url);
  return `<div class="app-tile-wrap"><div class="app-tile"><span class="app-icon">${esc(a.icon||'▣')}</span><b>${esc(a.name)}</b><small class="muted" style="display:block;margin:5px 0 9px">${esc(a.category||'عام')} · ${android?'Android':'ويب'}</small>${android?`<a class="app-action" href="${esc(launch)}" rel="noopener noreferrer">محاولة فتح التطبيق</a><a class="app-store-link" href="${esc(play)}" target="_blank" rel="noopener noreferrer">صفحة Google Play</a>`:`<a class="app-action" href="${esc(safeHttpsUrl(a.url))}" target="_blank" rel="noopener noreferrer">فتح الموقع</a>`}</div><div class="toolbar" style="justify-content:center;margin-top:4px"><button class="link-btn" data-edit-app="${esc(a.id)}">تعديل</button><button class="link-btn" data-delete="apps" data-id="${esc(a.id)}">إزالة</button></div></div>`;
}).join('')||empty('لم تضف تطبيقات بعد')}</div><div class="security-box"><b>معلومة مهمة عن تطبيقات Android</b><p>مِحور يعمل كتطبيق ويب، لذلك لا يستطيع قراءة قائمة ملفات APK المثبتة على الهاتف. يمكنك تسجيل اسم التطبيق ثم لصق رابط Google Play أو إدخال معرّف الحزمة (Package name)، ومحاولة فتح التطبيق المثبت أو الانتقال إلى صفحته في المتجر. يعتمد نجاح الفتح المباشر على دعم التطبيق والمتصفح وإعدادات Android.</p></div>`}
function notesPage(){return `<div class="section-head"><h3>الملاحظات والأفكار</h3><button class="primary" id="addNote">＋ ملاحظة</button></div><div class="app-grid">${data.notes.map(n=>`<div class="panel"><h3>${esc(n.title)}</h3><p class="tiny" style="white-space:pre-wrap;line-height:1.8">${esc(n.body)}</p><small class="muted">${dateFmt(n.date)}</small><div class="toolbar"><button class="link-btn" data-edit-note="${esc(n.id)}">تعديل</button><button class="link-btn" data-delete="notes" data-id="${esc(n.id)}">حذف</button></div></div>`).join('')||empty('مساحة لتدوين الأفكار والمعلومات غير الحساسة')}</div>`}
function settingsPage(){return `<div class="grid-2"><div class="panel"><h3>التفضيلات العامة</h3><div class="form-grid"><label>العملة الافتراضية<select id="baseCurrency"><option value="IQD" ${data.settings.baseCurrency==='IQD'?'selected':''}>الدينار العراقي</option><option value="USD" ${data.settings.baseCurrency==='USD'?'selected':''}>الدولار الأمريكي</option></select></label><label>طريقة عرض الأرصدة<select id="displayCurrency"><option value="both" ${data.settings.displayCurrency==='both'?'selected':''}>العملتان معاً</option><option value="IQD" ${data.settings.displayCurrency==='IQD'?'selected':''}>الدينار</option><option value="USD" ${data.settings.displayCurrency==='USD'?'selected':''}>الدولار</option></select></label><label>سعر 1 دولار بالدينار<input id="usdRate" type="number" min="1" step="1" value="${Number(data.settings.usdRate)||1500}"></label><label>المظهر<select id="theme"><option value="system" ${data.settings.theme==='system'?'selected':''}>حسب الجهاز</option><option value="light" ${data.settings.theme==='light'?'selected':''}>فاتح</option><option value="dark" ${data.settings.theme==='dark'?'selected':''}>داكن</option><option value="gradient" ${data.settings.theme==='gradient'?'selected':''}>متدرج عصري</option></select></label></div><button class="primary" id="savePrefs" style="margin-top:14px">حفظ التفضيلات</button><div class="security-box"><b>تثبيت المظهر</b><p>تُزامن تفضيلات المظهر والعملة مع حسابك عند تفعيل الاتصال السحابي.</p></div></div><div class="panel"><h3>النسخ الاحتياطي والبيانات</h3><p class="tiny muted">نزّل نسخة JSON من بياناتك للاحتفاظ بها، أو استورد نسخة سابقة. احتفظ بالملف في مكان خاص وآمن.</p><div class="toolbar"><button class="primary" id="backup">تنزيل نسخة احتياطية</button><label class="secondary" style="cursor:pointer">استيراد نسخة<input id="restore" type="file" accept="application/json" hidden></label></div><div class="security-box"><b>حالة الاتصال</b><p>${cloud?'الحساب متصل بالسحابة. تتم مزامنة السجلات عبر حسابك.':'وضع محلي تجريبي: البيانات محفوظة على هذا المتصفح فقط ولا تتم مزامنتها.'}</p></div></div></div><div class="panel" style="margin-top:16px"><h3>الحماية والخصوصية</h3><div class="security-box"><b>تشخيص إعداد Firebase</b><p>${configured?'إعدادات Firebase الأساسية موجودة. معرّف المشروع: '+esc(FIREBASE_CONFIG.projectId):'الإعدادات غير مكتملة؛ التطبيق يعمل محلياً. الحقول الناقصة أو التي ما زالت بالقيم الافتراضية: '+missingFirebaseKeys.join('، ')+'. افتح config.js واستبدل القيم من إعدادات تطبيق الويب في Firebase.'}</p><p>إذا عدّلت config.js ولم يتغير الوضع، حدّث الموقع تحديثاً قسرياً وامسح بيانات الموقع أو أزل Service Worker القديم من إعدادات المتصفح.</p></div><div class="security-box"><b>تسجيل الدخول</b><p>فعّل Email/Password في Firebase Authentication، وأضف نطاق GitHub Pages إلى Authorized domains، واستخدم كلمة مرور فريدة وقوية.</p></div><div class="security-box"><b>عزل البيانات</b><p>قواعد Firestore المرفقة تقصر القراءة والكتابة على UID صاحب الحساب والمجموعات التي يستخدمها التطبيق. مفتاح App Check غير مضاف حالياً؛ فعّله من Firebase قبل فرضه على Firestore. لا تضع مفاتيح خادم أو أسراراً في ملفات الواجهة العامة.</p></div><div class="security-box"><b>حدود الحماية</b><p>Firebase يوفر تشفير النقل والتخزين وإدارة الهوية، لكنه ليس تشفيراً تاماً بين الأجهزة (End-to-End). لا تسجل أسرار البطاقات أو كلمات المرور أو معلومات شديدة الحساسية هنا.</p></div></div>`}
function bindPage(){const on=(id,fn)=>{const e=$(id);if(e)e.onclick=fn};$$('.manage-budget').forEach(b=>b.onclick=budgetForm);on('#customDashboard',dashboardCustomizeForm);on('#addRecurring',()=>recurringForm());on('#addDebt',()=>debtForm());on('#addSaving',()=>savingForm());on('#addIncome',()=>transactionForm('income'));on('#addExpense',()=>transactionForm('expense'));on('#addTransfer',transferForm);on('#addEvent',()=>eventForm());on('#addTask',()=>taskForm());on('#addAccount',()=>accountForm());on('#addProject',()=>projectForm());on('#addApp',()=>appForm());on('#addNote',()=>noteForm());on('#enableNotifications',requestNotificationPermission);on('#savePrefs',async()=>{await saveSettings({baseCurrency:$('#baseCurrency').value,displayCurrency:$('#displayCurrency').value,usdRate:Number($('#usdRate').value),theme:$('#theme').value});toast('تم تحديث الإعدادات')});on('#backup',backup);const restore=$('#restore');if(restore)restore.onchange=restoreBackup;on('#exportCsv',exportCsv);on('#exportReportCsv',exportAnnualReportCsv);const ry=$('#reportYear'),ra=$('#reportAccount'),rc=$('#reportCategory');if(ry)ry.onchange=()=>{reportYear=ry.value;render()};if(ra)ra.onchange=()=>{reportAccount=ra.value;render()};if(rc)rc.onchange=()=>{reportCategory=rc.value;render()};$$('[data-go]').forEach(b=>b.onclick=()=>nav(b.dataset.go));$$('[data-delete]').forEach(b=>b.onclick=async()=>{if(confirm('هل تريد حذف هذا السجل؟')){try{await remove(b.dataset.delete,b.dataset.id);toast('تم الحذف')}catch(e){console.error(e);toast(e.message||'تعذر الحذف')}}});$$('[data-done]').forEach(b=>b.onclick=async()=>{const t=data.tasks.find(x=>x.id===b.dataset.done);if(t)await put('tasks',{...t,done:!t.done})});$$('[data-edit-tx]').forEach(b=>b.onclick=()=>{const t=data.transactions.find(x=>x.id===b.dataset.editTx);if(t)editTransactionForm(t)});$$('[data-edit-account]').forEach(b=>b.onclick=()=>{const a=data.accounts.find(x=>x.id===b.dataset.editAccount);if(a)accountForm(a)});$$('[data-edit-project]').forEach(b=>b.onclick=()=>{const p=data.projects.find(x=>x.id===b.dataset.editProject);if(p)projectForm(p)});$$('[data-edit-event]').forEach(b=>b.onclick=()=>{const e=data.events.find(x=>x.id===b.dataset.editEvent);if(e)eventForm(e)});$$('[data-event-status]').forEach(b=>b.onclick=async()=>{const e=data.events.find(x=>x.id===b.dataset.id);if(e){await put('events',{...e,status:b.dataset.eventStatus,completedAt:b.dataset.eventStatus==='completed'?new Date().toISOString():null});toast('تم تحديث حالة الموعد')}});
 $$('[data-delete-setting]').forEach(b=>b.onclick=async()=>{if(!confirm('حذف هذا السجل؟'))return;const key=b.dataset.deleteSetting;await saveSettings({[key]:(data.settings[key]||[]).filter(x=>x.id!==b.dataset.id)});toast('تم الحذف')});
 $$('[data-generate-recurring]').forEach(b=>b.onclick=()=>generateRecurring(b.dataset.generateRecurring));$$('[data-edit-recurring]').forEach(b=>b.onclick=()=>{const x=(data.settings.recurring||[]).find(y=>y.id===b.dataset.editRecurring);if(x)recurringForm(x)});$$('[data-edit-debt]').forEach(b=>b.onclick=()=>{const x=(data.settings.debts||[]).find(y=>y.id===b.dataset.editDebt);if(x)debtForm(x)});$$('[data-edit-saving]').forEach(b=>b.onclick=()=>{const x=(data.settings.savingsGoals||[]).find(y=>y.id===b.dataset.editSaving);if(x)savingForm(x)});
 $$('[data-add-saving]').forEach(b=>b.onclick=()=>addSavingAmount(b.dataset.addSaving));
 $$('[data-edit-budget]').forEach(b=>b.onclick=()=>budgetForm(b.dataset.editBudget));
 $$('[data-delete-budget]').forEach(b=>b.onclick=async()=>{const cat=b.dataset.deleteBudget;if(!confirm('حذف ميزانية فئة '+cat+'؟'))return;const next={...(data.settings.budget||{})};delete next[cat];await saveSettings({budget:next});toast('تم حذف الميزانية')});
 $$('[data-edit-task]').forEach(b=>b.onclick=()=>{const t=data.tasks.find(x=>x.id===b.dataset.editTask);if(t)taskForm(t)});
 $$('[data-edit-app]').forEach(b=>b.onclick=()=>{const a=data.apps.find(x=>x.id===b.dataset.editApp);if(a)appForm(a)});
 $$('[data-edit-note]').forEach(b=>b.onclick=()=>{const n=data.notes.find(x=>x.id===b.dataset.editNote);if(n)noteForm(n)});
}

function dashboardCustomizeForm(){const ids=['kpis','chart','events','tasks','projects','transactions'],labels=['المؤشرات الرئيسية','مخطط الدخل والمصروفات','المواعيد القادمة','المهام المفتوحة','مؤشرات المشاريع','آخر الحركات المالية'],hidden=data.settings.dashboardHidden||[];openForm('تخصيص لوحة القيادة',ids.map((id,i)=>({name:id,label:labels[i],type:'select',options:[{value:'show',label:'إظهار'},{value:'hide',label:'إخفاء'}]})),Object.fromEntries(ids.map(id=>[id,hidden.includes(id)?'hide':'show'])),async v=>saveSettings({dashboardHidden:ids.filter(id=>v[id]==='hide')}))}
function recurringForm(existing=null){const cats=[...new Set(['المنزل','الطعام','النقل','الصحة','التعليم','الاتصالات','الترفيه','التسوق','فواتير','راتب','عمل إضافي','أرباح','أخرى',...data.transactions.map(t=>t.category).filter(Boolean),...(existing?.category?[existing.category]:[])])];openForm(existing?'تعديل معاملة متكررة':'إضافة معاملة متكررة',[{name:'title',label:'البيان',required:true},{name:'type',label:'النوع',type:'select',options:[{value:'expense',label:'مصروف'},{value:'income',label:'دخل'}]},{name:'amount',label:'المبلغ',type:'number',min:.01,step:.01,required:true},{name:'currency',label:'العملة',type:'select',options:[{value:'IQD',label:'دينار عراقي'},{value:'USD',label:'دولار أمريكي'}]},{name:'category',label:'الفئة',type:'select',options:cats.map(x=>({value:x,label:x}))},{name:'frequency',label:'التكرار',type:'select',options:['أسبوعي','شهري','سنوي'].map(x=>({value:x,label:x}))},{name:'accountId',label:'الحساب',type:'select',options:[{value:'',label:'غير محدد'},...data.accounts.map(a=>({value:a.id,label:a.name}))]},{name:'memo',label:'ملاحظات',type:'textarea',full:true}],{...(existing||{}),type:existing?.type||'expense',currency:existing?.currency||data.settings.baseCurrency,frequency:existing?.frequency||'شهري'},async v=>{if(!(Number(v.amount)>0))throw Error('المبلغ يجب أن يكون أكبر من صفر');const arr=data.settings.recurring||[],item={...(existing||{}),...v,id:existing?.id||uid(),amount:Number(v.amount),createdAt:existing?.createdAt||new Date().toISOString()};await saveSettings({recurring:existing?arr.map(x=>x.id===existing.id?item:x):[...arr,item]})})}
async function generateRecurring(id){
 const r=(data.settings.recurring||[]).find(x=>x.id===id);if(!r)return;
 const now=new Date(),day=new Date(now);day.setDate(day.getDate()-((day.getDay()+6)%7));
 const key=r.frequency==='سنوي'?today().slice(0,4):r.frequency==='أسبوعي'?localDateKey(day):today().slice(0,7);
 if(r.lastGeneratedKey===key||(data.transactions||[]).some(t=>t.recurringId===id&&t.recurringPeriod===key))return toast('تم تسجيل هذه الفترة مسبقاً');
 if(recurringLocks.has(id))return toast('جارٍ تسجيل هذه المعاملة؛ انتظر قليلاً');recurringLocks.add(id);
 try{
  const tx={id:uid(),title:r.title,amount:Number(r.amount),currency:r.currency||'IQD',type:r.type,category:r.category||'متكرر',date:today(),accountId:r.accountId||'',memo:r.memo||'معاملة متكررة',recurringId:id,recurringPeriod:key};
  const updates=[];if(tx.accountId){const a=data.accounts.find(x=>x.id===tx.accountId);if(a){const delta=convertCurrency(tx.amount,tx.currency,a.currency||tx.currency);updates.push({...a,balance:Number(a.balance)+(tx.type==='income'?delta:-delta)})}}
  await writeFinancialTransaction(tx,updates);
  await saveSettings({recurring:(data.settings.recurring||[]).map(x=>x.id===id?{...x,lastGeneratedKey:key}:x)});
  toast('تم تسجيل المعاملة المتكررة');
 }catch(e){console.error('[MIHWAR] recurring transaction:',e);toast(e.message||'تعذر تسجيل المعاملة المتكررة')}
 finally{recurringLocks.delete(id)}
}
function debtForm(existing=null){openForm(existing?'تعديل دين أو مستحق':'إضافة دين أو مستحق',[{name:'title',label:'البيان / الجهة',required:true},{name:'direction',label:'الاتجاه',type:'select',options:[{value:'owedToMe',label:'مبلغ مستحق لي'},{value:'iOwe',label:'مبلغ مستحق علي'}]},{name:'amount',label:'المبلغ',type:'number',min:.01,step:.01,required:true},{name:'currency',label:'العملة',type:'select',options:[{value:'IQD',label:'دينار عراقي'},{value:'USD',label:'دولار أمريكي'}]},{name:'dueDate',label:'تاريخ الاستحقاق',type:'date'},{name:'memo',label:'ملاحظات',type:'textarea',full:true}],{...(existing||{}),direction:existing?.direction||'iOwe',currency:existing?.currency||data.settings.baseCurrency},async v=>{if(!(Number(v.amount)>0))throw Error('أدخل مبلغاً صحيحاً');const arr=data.settings.debts||[],item={...(existing||{}),...v,id:existing?.id||uid(),amount:Number(v.amount)};await saveSettings({debts:existing?arr.map(x=>x.id===existing.id?item:x):[...arr,item]})})}
function savingForm(existing=null){openForm(existing?'تعديل هدف ادخار':'إنشاء هدف ادخار',[{name:'title',label:'اسم الهدف',required:true},{name:'target',label:'المبلغ المستهدف',type:'number',min:.01,step:.01,required:true},{name:'saved',label:'المبلغ المدخر حالياً',type:'number',min:0,step:.01},{name:'currency',label:'العملة',type:'select',options:[{value:'IQD',label:'دينار عراقي'},{value:'USD',label:'دولار أمريكي'}]},{name:'targetDate',label:'التاريخ المستهدف',type:'date'}],{...(existing||{}),saved:existing?.saved??0,currency:existing?.currency||data.settings.baseCurrency},async v=>{if(!(Number(v.target)>0))throw Error('حدد المبلغ المستهدف');const arr=data.settings.savingsGoals||[],item={...(existing||{}),...v,id:existing?.id||uid(),target:Number(v.target),saved:Number(v.saved||0)};await saveSettings({savingsGoals:existing?arr.map(x=>x.id===existing.id?item:x):[...arr,item]})})}
function addSavingAmount(id){const g=(data.settings.savingsGoals||[]).find(x=>x.id===id);if(!g)return;openForm('إضافة مبلغ إلى هدف الادخار',[{name:'amount',label:'المبلغ المضاف',type:'number',min:.01,step:.01,required:true}],{},async v=>{if(!(Number(v.amount)>0))throw Error('أدخل مبلغاً صحيحاً');await saveSettings({savingsGoals:(data.settings.savingsGoals||[]).map(x=>x.id===id?{...x,saved:Number(x.saved||0)+Number(v.amount)}:x)})})}

function budgetForm(category=null){const current=data.settings.budget||{},cats=[...new Set(['المنزل','الطعام','النقل','الصحة','التعليم','الاتصالات','الترفيه','التسوق','فواتير','أخرى',...data.transactions.map(t=>t.category).filter(Boolean),...Object.keys(current)])],existing=category&&Object.prototype.hasOwnProperty.call(current,category);openForm(existing?'تعديل ميزانية شهرية':'إضافة أو تحديد ميزانية شهرية',[{name:'category',label:'الفئة',type:'select',options:cats.map(x=>({value:x,label:x}))},{name:'limit',label:'الحد الشهري بعملة '+baseCurrency(),type:'number',min:1,step:1,required:true}],{category:category||'',limit:existing?current[category]:''},async v=>{await saveSettings({budget:{...(data.settings.budget||{}),[v.category]:Number(v.limit)}})})}
function transactionForm(type){const cats=type==='income'?['راتب','عمل إضافي','أرباح','هدية','أخرى']:['المنزل','الطعام','النقل','الصحة','التعليم','الاتصالات','الترفيه','التسوق','فواتير','أخرى'];openForm(type==='income'?'إضافة دخل':'إضافة مصروف',[{name:'title',label:'البيان',required:true},{name:'amount',label:'المبلغ',type:'number',min:0.01,step:'0.01',required:true},{name:'currency',label:'العملة',type:'select',options:[{value:'IQD',label:'دينار عراقي'},{value:'USD',label:'دولار أمريكي'}]},{name:'category',label:'الفئة',type:'select',options:cats.map(x=>({value:x,label:x}))},{name:'date',label:'التاريخ',type:'date',value:today()},{name:'accountId',label:'الحساب',type:'select',options:[{value:'',label:'غير محدد'},...data.accounts.map(a=>({value:a.id,label:a.name+' · '+a.currency}))]},{name:'memo',label:'ملاحظات',type:'textarea',full:true}],{currency:data.settings.baseCurrency,date:today()},async v=>{if(!(Number(v.amount)>0))throw Error('يجب أن يكون المبلغ أكبر من صفر');const tx={id:uid(),...v,type};const updates=[];if(v.accountId){const a=data.accounts.find(x=>x.id===v.accountId);if(a){const delta=convertCurrency(v.amount,v.currency,a.currency||'IQD');updates.push({...a,balance:Number(a.balance)+(type==='income'?delta:-delta)})}}await writeFinancialTransaction(tx,updates)})}

function transferForm(){
  if(data.accounts.length<2)return toast('أضف حسابين على الأقل قبل إجراء التحويل');
  openForm('تحويل بين حسابين',[{name:'accountId',label:'من الحساب',type:'select',options:data.accounts.map(a=>({value:a.id,label:a.name+' · '+a.currency}))},{name:'transferTo',label:'إلى الحساب',type:'select',options:data.accounts.map(a=>({value:a.id,label:a.name+' · '+a.currency}))},{name:'amount',label:'المبلغ من الحساب الأول',type:'number',min:0.01,step:'0.01',required:true},{name:'date',label:'التاريخ',type:'date',value:today()},{name:'memo',label:'ملاحظات',type:'text'}],{date:today()},async v=>{
    if(v.accountId===v.transferTo)throw Error('اختر حسابين مختلفين');
    if(!(Number(v.amount)>0))throw Error('يجب أن يكون المبلغ أكبر من صفر');
    const from=data.accounts.find(a=>a.id===v.accountId),to=data.accounts.find(a=>a.id===v.transferTo);
    const targetAmount=convertCurrency(v.amount,from.currency||'IQD',to.currency||'IQD');
    const tx={id:uid(),title:'تحويل: '+from.name+' ← '+to.name,type:'transfer',category:'تحويل',date:v.date,amount:Number(v.amount),currency:from.currency||'IQD',accountId:from.id,transferTo:to.id,targetAmount,targetCurrency:to.currency||'IQD',memo:v.memo};
    await writeFinancialTransaction(tx,[{...from,balance:Number(from.balance)-Number(v.amount)},{...to,balance:Number(to.balance)+targetAmount}]);
  })
}
function eventForm(existing=null){const oldDate=existing?.date,oldTime=existing?.time;const reminderOptions=[{value:'0',label:'عند الموعد'},{value:'5',label:'قبل 5 دقائق'},{value:'10',label:'قبل 10 دقائق'},{value:'15',label:'قبل 15 دقيقة'},{value:'30',label:'قبل 30 دقيقة'},{value:'60',label:'قبل ساعة'},{value:'1440',label:'قبل يوم'}];openForm(existing?'تعديل الموعد وإعادة جدولته':'إضافة موعد',[{name:'title',label:'عنوان الموعد',required:true},{name:'date',label:'التاريخ',type:'date',value:today()},{name:'time',label:'الوقت',type:'time'},{name:'place',label:'المكان'},{name:'category',label:'التصنيف',type:'select',options:['شخصي','عمل','اجتماع','صحي','أخرى'].map(x=>({value:x,label:x}))},{name:'reminderMinutes',label:'التنبيه المسبق بالدقائق',type:'select',options:reminderOptions},{name:'status',label:'الحالة',type:'select',options:[{value:'scheduled',label:'مجدول'},{value:'completed',label:'مكتمل'},{value:'incomplete',label:'غير مكتمل'}]},{name:'details',label:'التفاصيل',type:'textarea',full:true}],{...(existing||{}),date:existing?.date||today(),time:existing?.time||'09:00',reminderMinutes:String(existing?.reminderMinutes??15),status:existing?.status||'scheduled'},async v=>{const history=[...(existing?.scheduleHistory||[])];if(existing&&(v.date!==oldDate||v.time!==oldTime))history.push({date:oldDate,time:oldTime,changedAt:new Date().toISOString()});const item={...(existing||{}),...v,id:existing?.id||uid(),reminderMinutes:Number(v.reminderMinutes||0),scheduleHistory:history,notifiedFor:null};await put('events',item);scheduleEventNotifications()})}

function taskForm(existing=null){openForm(existing?'تعديل المهمة':'إضافة مهمة',[{name:'title',label:'المهمة',required:true},{name:'date',label:'تاريخ الاستحقاق',type:'date',value:today()},{name:'priority',label:'الأولوية',type:'select',options:['منخفضة','عادية','عالية','عاجلة'].map(x=>({value:x,label:x}))},{name:'details',label:'تفاصيل',type:'textarea',full:true}],{...(existing||{}),date:existing?.date||today(),priority:existing?.priority||'عادية'},v=>put('tasks',{...(existing||{}),...v,id:existing?.id||uid(),done:existing?.done??false}))}
function accountForm(existing=null){openForm(existing?'تعديل حساب أو بطاقة':'إضافة حساب أو بطاقة',[{name:'name',label:'اسم الحساب / البطاقة',required:true},{name:'bank',label:'اسم البنك أو الجهة'},{name:'type',label:'النوع',type:'select',options:['حساب بنكي','نقدي','Visa','Mastercard','محفظة إلكترونية'].map(x=>({value:x,label:x}))},{name:'balance',label:'الرصيد الحالي',type:'number',step:'0.01'},{name:'currency',label:'العملة',type:'select',options:[{value:'IQD',label:'دينار عراقي'},{value:'USD',label:'دولار أمريكي'}]},{name:'last4',label:'آخر أربعة أرقام فقط',maxLength:4},{name:'expiry',label:'تاريخ الانتهاء (اختياري)',type:'month'}],{...(existing||{}),type:existing?.type||'حساب بنكي',currency:existing?.currency||data.settings.baseCurrency,balance:existing?.balance??0},v=>put('accounts',{...(existing||{}),id:existing?.id||uid(),...v,balance:Number(v.balance||0)}))}

function projectForm(existing=null){openForm(existing?'تعديل المشروع':'إضافة مشروع',[{name:'title',label:'اسم المشروع',required:true},{name:'status',label:'الحالة',type:'select',options:['قيد التنفيذ','مخطط','متوقف','مكتمل'].map(x=>({value:x,label:x}))},{name:'progress',label:'نسبة الإنجاز %',type:'number',min:0,max:100,step:1},{name:'startDate',label:'تاريخ بداية المشروع',type:'date'},{name:'endDate',label:'الموعد المستهدف للإنجاز',type:'date'},{name:'description',label:'الوصف والتفاصيل',type:'textarea',full:true}],{...(existing||{}),status:existing?.status||'قيد التنفيذ',progress:existing?.progress??0,startDate:existing?.startDate||today()},v=>{if(v.endDate&&v.startDate&&v.endDate<v.startDate)throw Error('تاريخ الإنجاز يجب أن يكون بعد تاريخ البداية');if(v.progress<0||v.progress>100)throw Error('نسبة الإنجاز يجب أن تكون بين 0 و100');return put('projects',{...(existing||{}),id:existing?.id||uid(),...v,progress:Number(v.progress||0),status:Number(v.progress)===100?'مكتمل':v.status})})}

function appForm(existing=null){
  const initKind=existing?(existing.kind||(existing.packageName?'android':'web')):'android';
  openForm(existing?'تعديل التطبيق':'إضافة تطبيق',[{name:'kind',label:'نوع التطبيق',type:'select',options:[{value:'android',label:'تطبيق Android من Google Play'},{value:'web',label:'تطبيق ويب / موقع'}]},{name:'name',label:'اسم التطبيق',required:true,maxLength:80},{name:'packageName',label:'رابط Google Play أو معرّف الحزمة',placeholder:'https://play.google.com/store/apps/details?id=com.example.app',maxLength:500},{name:'url',label:'رابط الموقع (لتطبيقات الويب)',type:'url',placeholder:'https://example.com',maxLength:500},{name:'icon',label:'رمز أو إيموجي',value:'▣',maxLength:12},{name:'category',label:'التصنيف',type:'select',options:['عمل','إنتاجية','مال','تعليم','أدوات','أخرى'].map(x=>({value:x,label:x}))}],{...(existing||{}),kind:initKind,icon:existing?.icon||'▣',category:existing?.category||'أخرى'},v=>{
    const kind=v.kind||'android';
    if(!v.name.trim())throw Error('اكتب اسم التطبيق');
    if(kind==='android'){
      const raw=String(v.packageName||'').trim();let pkg=raw;
      if(/^https:\/\//i.test(raw)){try{const u=new URL(raw);if(u.origin!=='https://play.google.com'||u.pathname!=='/store/apps/details')throw Error();pkg=u.searchParams.get('id')||''}catch{throw Error('ألصق رابط صفحة التطبيق الصحيحة من Google Play')}}
      if(!/^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/.test(pkg))throw Error('أدخل رابط Google Play أو معرّف حزمة صحيحاً مثل com.example.app');
      return put('apps',{...(existing||{}),id:existing?.id||uid(),kind:'android',name:v.name.trim(),packageName:pkg,playUrl:`https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`,icon:v.icon||'▣',category:v.category||'أخرى'});
    }
    if(!/^https:\/\//i.test(v.url))throw Error('أدخل رابطاً يبدأ بـ https://');
    return put('apps',{...(existing||{}),id:existing?.id||uid(),kind:'web',name:v.name.trim(),url:v.url.trim(),icon:v.icon||'▣',category:v.category||'أخرى'});
  });
}
function noteForm(existing=null){openForm(existing?'تعديل الملاحظة':'ملاحظة جديدة',[{name:'title',label:'العنوان',required:true},{name:'body',label:'المحتوى',type:'textarea',full:true}],existing||{},v=>put('notes',{...(existing||{}),...v,id:existing?.id||uid(),date:existing?.date||today()}))}
function backup(){const blob=new Blob([JSON.stringify({version:1,exportedAt:new Date().toISOString(),data},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='mihwar-backup-'+today()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);toast('تم تجهيز النسخة الاحتياطية')}
async function restoreBackup(e){const f=e.target.files[0];if(!f)return;try{if(f.size>10*1024*1024)throw Error('حجم النسخة يتجاوز 10 ميغابايت');const obj=JSON.parse(await f.text());if(!obj.data||typeof obj.data!=='object'||!confirm('سيتم دمج بيانات النسخة مع بيانات الحساب الحالي. هل تتابع؟'))return;const cols=['transactions','accounts','events','tasks','apps','notes','projects'];const ops=[];const nowIso=new Date().toISOString();for(const col of cols){if(obj.data[col]!==undefined&&!Array.isArray(obj.data[col]))throw Error('تنسيق غير صالح: '+col);for(const x of (obj.data[col]||[])){if(!x||typeof x!=='object'||Array.isArray(x))continue;ops.push({col,item:{...x,id:String(x.id||uid()).slice(0,128),updatedAt:x.updatedAt||nowIso}})}}if(cloud&&user){const {db,api}=window.MIH;for(let i=0;i<ops.length;i+=400){const batch=api.writeBatch(db);for(const {col,item} of ops.slice(i,i+400)){const {id,...body}=item;batch.set(api.doc(db,'users',user.uid,col,id),body,{merge:true})}await batch.commit()}}else{for(const {col,item} of ops){const idx=data[col].findIndex(y=>y.id===item.id);if(idx<0)data[col].unshift(item);else data[col][idx]=item}saveLocal();render()}if(obj.data.settings&&typeof obj.data.settings==='object')await saveSettings(obj.data.settings);toast('اكتمل استيراد البيانات')}catch(err){console.error('[MIHWAR] Backup import:',err);toast(err.message||'ملف النسخة غير صالح')}finally{e.target.value=''}}
function exportAnnualReportCsv(){const year=reportYear,bc=baseCurrency(),rows=[['الشهر','الدخل '+bc,'المصروفات '+bc,'الصافي '+bc]];for(let m=1;m<=12;m++){const key=`${year}-${String(m).padStart(2,'0')}`,r=data.transactions.filter(t=>(t.date||'').startsWith(key)&&(!reportAccount||t.accountId===reportAccount)&&(!reportCategory||(t.category||'أخرى')===reportCategory));const inc=r.filter(t=>t.type==='income').reduce((a,t)=>a+toBase(t.amount,t.currency),0),exp=r.filter(t=>t.type==='expense').reduce((a,t)=>a+toBase(t.amount,t.currency),0);rows.push([key,Math.round(inc),Math.round(exp),Math.round(inc-exp)])}downloadCsv(rows,`mihwar-annual-report-${year}.csv`)}
function downloadCsv(rows,name){const csv='\ufeff'+rows.map(r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(',')).join('\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500)}
function exportCsv(){const rows=[['البيان','النوع','الفئة','التاريخ','المبلغ','العملة'],...data.transactions.map(t=>[t.title,t.type,t.category,t.date,t.amount,t.currency])];downloadCsv(rows,'mihwar-transactions-'+today()+'.csv')}
let eventCheckTimer=null;const notifyingEventIds=new Set();
async function requestNotificationPermission(){if(!('Notification' in window)){toast('المتصفح لا يدعم إشعارات الويب');return}const result=await Notification.requestPermission();const status=$('#notificationStatus');if(status)status.textContent=result==='granted'?'تم تفعيل إشعارات الهاتف.':'لم يتم منح إذن الإشعارات؛ يمكنك تفعيله من إعدادات الموقع.';toast(result==='granted'?'تم تفعيل إشعارات الهاتف':'لم يتم تفعيل الإشعارات')}
function eventMoment(e){const key=eventDateKey(e);if(!key)return null;const time=e.time||'09:00';const d=new Date(`${key}T${time}:00`);return Number.isNaN(d.getTime())?null:d}
async function deliverEventNotice(e){if(notifyingEventIds.has(e.id))return;notifyingEventIds.add(e.id);const key=eventDateKey(e)||e.date||'';const title='موعد في مِحور: '+e.title,body=`${dateFmt(key)} · ${e.time||'09:00'}${e.place?' · '+e.place:''}`;toast(title+' — '+body);if('Notification' in window&&Notification.permission==='granted'){try{const reg=await navigator.serviceWorker?.ready;if(reg?.showNotification)await reg.showNotification(title,{body,icon:'./icon.svg',tag:'mihwar-event-'+e.id,data:{url:'./index.html'}});else new Notification(title,{body,tag:'mihwar-event-'+e.id})}catch(err){console.warn('[MIHWAR] Notification display failed:',err)}}try{await put('events',{...e,notifiedFor:key+'T'+(e.time||'09:00'),lastNotifiedAt:new Date().toISOString()})}finally{notifyingEventIds.delete(e.id)}}
function checkEventReminders(){const now=Date.now();for(const e of data.events){if(!isScheduledEvent(e))continue;const key=eventDateKey(e);if(!key)continue;const moment=eventMoment(e);if(!moment)continue;const due=moment.getTime()-(Number(e.reminderMinutes)||0)*60000;if(due<=now&&moment.getTime()>=now-24*60*60*1000&&e.notifiedFor!==key+'T'+(e.time||'09:00'))deliverEventNotice(e)}}
function scheduleEventNotifications(){if(eventCheckTimer)clearInterval(eventCheckTimer);checkEventReminders();eventCheckTimer=setInterval(checkEventReminders,30000)}
window.addEventListener('focus',checkEventReminders);
$$('.nav-item[data-page]').forEach(b=>b.addEventListener('click',()=>nav(b.dataset.page)));$('#themeToggle').onclick=()=>saveSettings({theme:document.body.classList.contains('dark')?'light':'dark'});$('#menuBtn').onclick=()=>{const opened=$('.sidebar').classList.toggle('open');$('#menuBtn').setAttribute('aria-expanded',String(opened));$('#sidebarBackdrop').classList.toggle('visible',opened)};$('#sidebarBackdrop').onclick=closeSidebar;document.addEventListener('keydown',e=>{if(e.key==='Escape')closeSidebar()});$('#itemDialog').addEventListener('close',()=>{editing=null;$('#itemForm').reset();$('#saveItem').disabled=false;$('#saveItem').textContent='حفظ'});$('#itemDialog').addEventListener('click',e=>{if(e.target===$('#itemDialog'))closeItemDialog()});$('#dialogCancel').onclick=closeItemDialog;$('#dialogClose').onclick=closeItemDialog;$$('.tab').forEach(b=>b.onclick=()=>{authMode=b.dataset.auth;$$('.tab').forEach(x=>x.classList.toggle('active',x===b));$('#authSubmit').textContent=authMode==='signup'?'إنشاء الحساب':'دخول آمن';$('#authPassword').autocomplete=authMode==='signup'?'new-password':'current-password'});
const globalSearch=$('#globalSearch');if(globalSearch){globalSearch.addEventListener('input',e=>showGlobalSearch(e.target.value));document.addEventListener('click',e=>{if(!e.target.closest('.global-search'))$('#globalSearchResults')?.classList.remove('visible')});$('#globalSearchResults')?.addEventListener('click',e=>{const b=e.target.closest('[data-search-page]');if(b){nav(b.dataset.searchPage);$('#globalSearchResults').classList.remove('visible');globalSearch.value=''}});document.addEventListener('keydown',e=>{if(e.key==='/'&&!['INPUT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();globalSearch.focus()}})}
if('serviceWorker' in navigator && location.protocol!=='file:'){
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!window.__mihwarSwReloaded){window.__mihwarSwReloaded=true;location.reload()}});
  navigator.serviceWorker.register('./sw.js').then(reg=>reg.update()).catch(err=>console.warn('[MIHWAR] Service worker:',err));
}
startFirebase().then(()=>scheduleEventNotifications());

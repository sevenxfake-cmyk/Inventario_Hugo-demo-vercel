'use strict';
const {createHash,randomBytes,randomUUID,timingSafeEqual,scrypt}=require('node:crypto');
const derive=require('node:util').promisify(scrypt);
const {createDatabase,fail}=require('./database');
const inventoryRules=require('../inventory-rules');

const digest=s=>createHash('sha256').update(String(s)).digest('hex');
const equal=(a,b)=>!!a&&!!b&&timingSafeEqual(Buffer.from(digest(a)),Buffer.from(digest(b)));
const token=()=>randomBytes(32).toString('base64url');
const cookie='__Host-eureka';
const duration=8*3600;
const accountInfo=a=>({id:a.id,name:a.name,username:a.username,
  role:a.admin?'admin':'operator',accessRole:a.admin?'administrator':'operator',
  permissions:a.admin?[]:['movements'],roleLabel:a.admin?'Administrador':'Operador'});
const empty=()=>({products:[],layout:[],empresas:[],history:[],version:1,revision:1,restoreEpoch:randomUUID()});
const clean=value=>typeof value==='string'?value.trim():'';
const username=value=>clean(value).toLowerCase();
async function hash(password,salt=token()){
  return salt+':'+(await derive(password,salt,64,{N:32768,r:8,p:3,maxmem:64*1024*1024})).toString('hex');
}
async function addAccount(sql,body,admin){
  const login=username(body.username),name=clean(body.name)||login;
  if(!/^[a-z0-9_.-]{3,48}$/.test(login)||name.length>70)fail('Usa un usuario de 3 a 48 letras, números, puntos o guiones.');
  if(typeof body.password!=='string'||body.password.length<12||body.password.length>128)fail('Usa una contraseña de 12 a 128 caracteres.');
  if(sql.prepare('SELECT id FROM accounts WHERE username=?').get(login))fail('Ese usuario ya existe.',409);
  const id=randomUUID();
  sql.prepare('INSERT INTO accounts VALUES(?,?,?,?,?)').run(id,login,name,await hash(body.password),admin?1:0);
  return sql.prepare('SELECT * FROM accounts WHERE id=?').get(id);
}
function photo(value){
  if(!value)return '';
  if(typeof value!=='string'||value.length>360000||
    !/^(?:\/assets\/products\/[\w.-]+\.(?:jpg|png|webp|jpeg)|data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$/i.test(value))
    fail('Hay una foto no compatible. Revisa la imagen y el tamaño.');
  return value;
}
function validateStructure(data,rules){
  if(!Array.isArray(data.layout)||!Array.isArray(data.empresas))fail('Falta la estructura del almacén.');
  for(const e of data.empresas)photo(e.image);
  for(const w of data.layout){
    photo(w.image);
    if(!Array.isArray(w.spaces))fail('Faltan los andamios.');
    for(const s of w.spaces){
      if(!Array.isArray(s.products))fail('Faltan los productos del nivel.');
      for(const p of s.products){
        if(!p.productId||!clean(p.level)||p.pendingSearch!==undefined)fail('Hay productos o niveles incompletos.');
        photo(p.evidenceImage);
      }
    }
  }
  rules.validateLayout(data,data);
}
function importData(input,rules){
  if(!input||!Array.isArray(input.products)||!Array.isArray(input.history))fail('Inventario incompleto.');
  const data={...empty(),products:input.products,empresas:input.empresas,layout:input.layout,history:input.history};
  const ids=new Set(),codes=new Set();
  for(const p of data.products){
    const code=rules.keyOf(p.sku);
    if(!code||!clean(p.id)||!clean(p.name)||!clean(p.category)||!Number.isSafeInteger(p.revision)||ids.has(p.id)||codes.has(code))
      fail('Se detectaron productos incompletos o códigos duplicados.');
    ids.add(p.id);codes.add(code);
    rules.amount(p.stock);rules.amount(p.price);rules.amount(p.minStock);photo(p.image);
  }
  for(const h of data.history){
    if(!clean(h.productId)||!clean(h.type)||!Number.isFinite(Date.parse(h.date)))fail('Hay movimientos incompletos.');
    rules.amount(h.previousStock);rules.amount(h.currentStock);
  }
  validateStructure(data,rules);
  return data;
}
function stateView(data){
  const locations=data.layout.flatMap(w=>w.spaces.map(s=>({id:s.id,name:s.name,warehouse:w.name,warehouseName:w.name,empresa_id:w.empresa_id,zone:'General',label:w.name+' / '+s.name})));
  const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Lima',year:'numeric',month:'2-digit'}).format(new Date());
  return {...data,locations,currentMonth:month,counts:[],locationCounts:[],periods:[],inventoryMonths:{}};
}

function createHandler(database=createDatabase(),env=process.env){
  const attempts=new Map();
  function limit(req){
    const now=Date.now();
    const source=String(req.headers['x-real-ip']||req.socket?.remoteAddress||'local');
    for(const [k,v] of attempts)if(now>=v.end)attempts.delete(k);
    if(!attempts.has(source))attempts.set(source,{count:0,end:now+300000});
    if(++attempts.get(source).count>12)fail('Espera unos minutos antes de volver a intentar.',429);
  }
  let readiness=null;
  async function route(req,res){
    const method=req.method,url=new URL(req.url,'https://inventory.local');
    const path=url.searchParams.get('path')||'';
    const body=req.body||{};
    const is=(verb,endpoint)=>method===verb&&path==='/api/'+endpoint;
    if(method!=='GET'&&(req.headers['x-eureka-client']!=='equipo'||!req.headers['content-type']?.startsWith('application/json')))
      fail('Solicitud no válida.',403);
    if(!env.EUREKA_ACTIVACION||!env.BLOB_READ_WRITE_TOKEN||!env.CRON_SECRET)fail('Falta configurar el almacenamiento de equipo.',503);
    if(is('GET','ready')){
      if(!readiness||readiness.until<Date.now())readiness={active:await database.provision(empty()),until:Date.now()+3600000};
      return {ok:true,active:readiness.active};
    }
    const setup=is('POST','activate'),login=is('POST','login');
    if(setup||login)limit(req);
    if(setup&&!equal(body.code,env.EUREKA_ACTIVACION))fail('El código de activación no es válido.',403);
    const sid=req.headers.cookie?.split(/;\s*/).find(v=>v.startsWith(cookie+'='))?.slice(cookie.length+1);
    const setCookie=(value,seconds)=>res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Strict');
    if(!setup&&!login&&!/^[A-Za-z0-9_-]{43}$/.test(sid||''))fail('Inicia sesión para acceder al equipo.',401);
    const db=await database.open(setup);
    const {sql}=db;
    try{
      if(setup||login){
        let account;
        if(setup){
          account=await addAccount(sql,body,true);
          db.save(empty());
        }else{
          account=sql.prepare('SELECT * FROM accounts WHERE username=?').get(username(body.username));
          const candidate=await hash(String(body.password||'').slice(0,129),account?.password.split(':')[0]||token());
          if(!account||!equal(candidate,account.password))fail('Usuario o contraseña incorrectos.',401);
        }
        const session=token();
        sql.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
        sql.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(session),account.id,Date.now()+duration*1000);
        await db.commit();readiness=null;setCookie(session,duration);
        return {user:accountInfo(account)};
      }
      const account=sql.prepare('SELECT a.* FROM accounts a JOIN sessions s ON s.account=a.id WHERE s.hash=? AND s.expires>?').get(digest(sid),Date.now());
      if(!account){setCookie('',0);fail('Sesión vencida. Vuelve a ingresar.',401);}
      if(is('POST','logout')){
        sql.prepare('DELETE FROM sessions WHERE hash=?').run(digest(sid));await db.commit();setCookie('',0);return {ok:true};
      }
      const user=accountInfo(account);
      if(is('GET','session'))return {user};
      if(is('GET','health'))return {ok:true,version:sql.prepare('SELECT version FROM inventory').get().version};
      const data=db.load();
      if(is('GET','state'))return stateView(data);
      if(is('GET','catalog'))return data;
      if(is('GET','inventories'))return {runs:[],workers:[],empresas:data.empresas};
      if(is('GET','activity'))return {records:data.history,events:data.history,hasMore:false};
      if(!account.admin&&!(method==='POST'&&/^\/api\/products\/[\w-]+\/movement$/.test(path)))
        fail('Esta acción requiere una cuenta de administrador.',403);
      if(method!=='GET'&&req.headers['x-eureka-epoch']!==data.restoreEpoch)fail('El inventario se restauró. Recarga los datos.',409);
      if(is('GET','team-info')){
        return {accounts:sql.prepare('SELECT id,name,username,admin FROM accounts ORDER BY admin DESC,username').all(),
          copies:await database.copies(),version:data.version,canImport:data.version===1&&data.products.length===0};
      }
      if(is('POST','accounts')){
        await addAccount(sql,body,false);await db.commit();return {ok:true};
      }
      if(is('POST','revoke')){
        if(!sql.prepare('DELETE FROM accounts WHERE id=? AND admin=0').run(clean(body.id)).changes)fail('Operador no encontrado.');
        await db.commit();return {ok:true};
      }
      if(is('POST','snapshot'))return database.snapshot(data,'manual');
      if(is('POST','download'))return database.recover(body.path);
      const challenges=new Map(JSON.parse(sql.prepare('SELECT items FROM challenges WHERE account=?').get(account.id)?.items||'[]'));
      const save=value=>{value.version++;db.save(value);};
      const rules=inventoryRules({user,reply:x=>x,save,challenges});
      if(is('POST','import')||is('POST','restore')){
        const importing=is('POST','import');
        if(body.version!==data.version)fail('Los datos cambiaron. Actualiza la pantalla antes de continuar.',409);
        if(importing&&(data.version!==1||data.products.length))fail('Solo se puede importar al iniciar un inventario vacío.',409);
        if(body.confirm!==(importing?'IMPORTAR':'RESTAURAR'))fail('Confirma la operación.');
        const source=importing?body.data:(await database.recover(body.path)).data;
        const next=importData(source,rules);
        next.version=data.version+1;next.revision=data.revision+1;
        db.save(next);sql.exec('DELETE FROM challenges');
        await database.snapshot(importing?next:data,importing?'importacion':'antes-de-restaurar');
        await db.commit();
        return {ok:true};
      }
      if(is('GET','inventories/layout'))return {layout:data.layout,empresas:data.empresas,revision:data.revision};
      if(is('POST','inventories/layout')){
        if(body.expectedRevision!==data.revision)fail('Otro usuario cambió la estructura. Se conserva tu borrador.',409);
        data.layout=body.layout;data.empresas=body.empresas;validateStructure(data,rules);
        data.revision++;save(data);await db.commit();
        return {layout:data.layout,empresas:data.empresas,revision:data.revision};
      }
      let result;
      if(is('POST','products')){
        photo(body.image);result=rules.addProduct(data,body);
      }else{
        const match=path.match(/^\/api\/products\/([\w-]+)(?:\/(movement|delete-challenge|delete-verify))?$/);
        if(!match)fail('Operación no disponible.',404);
        if(method==='PUT')photo(body.image);
        result=rules.changeProduct(data,match[1],match[2],method,body);
        for(const [id,c] of challenges)if(c.expires<Date.now())challenges.delete(id);
        sql.prepare('INSERT OR REPLACE INTO challenges VALUES(?,?)').run(account.id,JSON.stringify([...challenges]));
      }
      await db.commit();return result;
    }finally{db.close();}
  }
  return async function handler(req,res){
    res.setHeader('Cache-Control','private, no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    try{res.status(200).json(await route(req,res));}
    catch(error){
      if(!error.status)console.error('Error de almacenamiento',error.name,error.code);
      res.status(error.status||503).json({error:error.status?error.message:'No se pudo completar la operación. Actualiza los datos antes de volver a intentar.'});
    }
  };
}
module.exports={createHandler,equal};

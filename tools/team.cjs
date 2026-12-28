'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {createDatabase,fail}=require('../server/database');
const {createHandler}=require('../server/team');
const {chromium}=require('playwright');

const files=new Map();
const storage={
  async read(k){return files.get(k);},
  async write(k,bytes,etag,backup){
    if((files.get(k)?.etag??null)!==(etag??null))fail('Conflicto de versión',409);
    files.set(k,{bytes,etag:randomUUID(),backup,date:new Date()});
  },
  async copies(){
    return [...files].filter(([,f])=>f.backup).map(([path,f])=>({path,size:f.bytes.length,date:f.date})).reverse();
  }
};
const db=createDatabase(storage);
const env={EUREKA_ACTIVACION:randomUUID(),BLOB_READ_WRITE_TOKEN:'local-test',CRON_SECRET:'local-test'};
const team=createHandler(db,env);
const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/api/team'){
    let input='';for await(const chunk of req)input+=chunk;
    req.body=input?JSON.parse(input):{};
    res.status=n=>{res.statusCode=n;return res;};
    res.json=obj=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(obj));};
    return team(req,res);
  }
  const file=path.resolve('.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(process.cwd()+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();
  res.setHeader('Content-Type',file.endsWith('html')?'text/html; charset=utf-8':file.endsWith('js')?'application/javascript':file.endsWith('css')?'text/css':'application/octet-stream');
  res.end(fs.readFileSync(file));
});
server.listen(0,'127.0.0.1',async()=>{
  let browser,admin,operator;
  const errors=[];
  try{
    fs.mkdirSync('test-results',{recursive:true});
    const url='http://127.0.0.1:'+server.address().port+'/?equipo';
    browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
    async function open(width){
      const context=await browser.newContext({viewport:{width,height:900}});
      const page=await context.newPage();page.setDefaultTimeout(8000);
      page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
      await page.goto(url);
      const frame=page.frameLocator('#inventoryFrame');
      const el=s=>frame.locator(s).first();
      const call=(action,body)=>page.evaluate(async args=>{
        try{return await document.getElementById('inventoryFrame').contentWindow.api(...args);}
        catch(error){return {error:error.message,status:error.status};}
      },['/api/'+action,body?'POST':'GET',body]);
      await el('#loginForm').waitFor();
      return {page,call,el,click:s=>el(s).click(),fill:(s,v)=>el(s).fill(v)};
    }
    admin=await open(1360);
    const {page,call,click,fill,el}=admin;
    assert.equal((await call('ready')).active,false);
    assert.equal((await call('catalog')).status,401);
    assert.equal((await call('activate',{code:'demo'})).status,403);
    await click('#setupToggle');
    await fill('#setupName','Prueba privada');
    await fill('#setupCode',env.EUREKA_ACTIVACION);
    await fill('#loginUser','principal');
    await fill('#loginPassword',randomUUID());
    await click('#loginForm [type=submit]');
    await el('#newMove').waitFor();
    assert.equal((await call('catalog')).products.length,0);
    assert.equal((await call('ready')).active,true);
    assert.equal((await call('activate',{code:env.EUREKA_ACTIVACION})).status,409);
    await click('[data-workspace=settings]');
    await el('#zeroStock').waitFor();
    await page.waitForTimeout(350);await page.screenshot({path:'test-results/team.png'});
    const pass=randomUUID();
    await fill('#accountForm [name=name]','Prueba móvil');
    await fill('#accountForm [name=username]','movil');
    await fill('#accountForm [name=password]',pass);
    await click('#accountForm button');
    await el('[data-revoke]').waitFor();
    page.once('dialog',d=>d.accept('IMPORTAR'));
    await Promise.all([page.waitForEvent('load'),click('#zeroStock')]);
    await el('#newMove').waitFor();
    const state=await call('catalog');
    assert.equal(state.products.length,2278);
    assert(state.products.every(p=>p.stock===0));
    await click('[data-workspace=settings]');
    await click('#snapshotNow');
    const copy=(await call('team-info')).copies.find(x=>x.path.includes('-manual-'));
    assert(copy);
    console.log('OK · activación privada, permisos, catálogo en cero y copia SQLite');
    operator=await open(390);
    await operator.page.waitForTimeout(350);await operator.page.screenshot({path:'test-results/team-login.png'});
    await operator.fill('#loginUser','movil');await operator.fill('#loginPassword',pass);
    await operator.click('#loginForm [type=submit]');
    await operator.el('#newMove').waitFor();
    assert.equal((await operator.call('team-info')).status,403);
    assert.equal((await operator.call('products',{})).status,403);
    await operator.click('#newMove');await operator.fill('#moveFind',state.products[0].sku);
    await operator.click('#moveOptions button');await operator.fill('#moveAmount','3.25');
    await operator.click('#moveSave');await operator.el('#stockDialog').waitFor({state:'hidden'});
    const changed=await call('catalog');
    assert.equal(changed.products[0].stock,3.25);
    assert.equal(changed.history[0].workerName,'Prueba móvil');
    const stale={type:'Entrada',quantity:2,expectedStock:0,expectedRevision:1};
    assert.equal((await call('products/prod-1/movement',stale)).status,409);
    const x=await db.open(),y=await db.open();
    await x.commit();await assert.rejects(y.commit(),e=>e.status===409);x.close();y.close();
    console.log('OK · dos dispositivos, movimiento atribuido y bloqueo de escrituras simultáneas');
    const cron=require('../server/backup')(db,env);
    const mock={setHeader(){},status(n){this.code=n;return this;},json(value){this.value=value;}};
    await cron({method:'GET',headers:{}},mock);
    assert.equal(mock.code,401);
    await cron({method:'GET',headers:{authorization:'Bearer '+env.CRON_SECRET}},mock);
    assert.equal(mock.code,200);
    const daily=(await db.copies()).find(c=>c.path.includes('diaria'));
    assert.equal((await db.recover(daily.path)).data.products[0].stock,3.25);
    console.log('OK · trabajo diario autenticado y contenido del respaldo');
    const payload=await call('download',{path:copy.path});
    assert.equal(payload.data.products[0].stock,0);
    assert(!JSON.stringify(payload).includes(pass));
    assert.equal((await call('restore',{confirm:'RESTAURAR',version:state.version,path:copy.path})).status,409);
    const res=await call('restore',{confirm:'RESTAURAR',version:changed.version,path:copy.path});
    assert.equal(res.ok,true,JSON.stringify(res));
    assert.equal((await call('catalog')).products[0].stock,0);
    assert((await call('team-info')).copies.some(c=>c.path.includes('antes-de-restaurar')));
    assert.equal((await operator.call('products/prod-1/movement',stale)).status,409);
    await page.reload();await el('#newMove').waitFor();
    const account=(await call('team-info')).accounts.find(a=>a.username==='movil');
    assert.equal((await call('revoke',{id:account.id})).ok,true);
    assert.equal((await operator.page.request.get(new URL('/api/team?path=/api/catalog',url).href)).status(),401);
    assert.deepEqual(errors,[]);
    console.log('OK · restauración con copia previa, invalidación de ediciones y revocación');
  }catch(error){
    console.error(error);
    for(const tab of [admin,operator])if(tab)console.error((await tab.el('body').innerText().catch(()=>'-')).slice(0,600));
    process.exitCode=1;
  }finally{await browser?.close();server.close();}
});

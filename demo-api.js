/* Public, fictional demo. No production database or credentials are used. */
(() => {
  'use strict';
  if(window.teamMode)return;
  const KEY = 'inventario-hugo-demo-v2';
  const epochKey=KEY+'-epoch';
  const epoch=localStorage.getItem(epochKey);
  window.demoWasReset=()=>localStorage.getItem(epochKey)!==epoch;
  const user = {id:'demo-admin', name:'Eureka Clean', username:'demo', role:'admin', accessRole:'administrator', roleLabel:'Administrador demo'};
  const month = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Lima',year:'numeric',month:'2-digit'}).format(new Date());
  function seed() { return window.DemoSeed.create(); }
  const fail = (message,status=422) => { throw Object.assign(new Error(message),{status}); };
  function read(){
    const raw=localStorage.getItem(KEY);
    if(raw===null)return seed();
    try{
      const db=JSON.parse(raw);
      if(Array.isArray(db.products)&&Array.isArray(db.layout)&&Array.isArray(db.empresas)&&
          Array.isArray(db.history)&&Number.isInteger(db.revision)&&Number.isInteger(db.version))return db;
    }catch{}
    fail('No se pueden leer los datos locales. Se conservaron sin sobrescribir.',500);
  }
  function save(db){
    db.version++;
    try{localStorage.setItem(KEY,JSON.stringify(db));}
    catch{fail('No se guardó el cambio. Revisa el espacio del navegador o reduce el tamaño de las imágenes.',507);}
  }
  const challenges=new Map();
  const {changeProduct,addProduct,validateLayout}=inventoryRules({user,save,reply:(...args)=>reply(...args),challenges});
  const nativeFetch=window.fetch.bind(window);
  const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
  window.fetch=async (input,options={})=>{
    const url=new URL(typeof input==='string'?input:input.url,location.href);
    if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return nativeFetch(input,options);
    const method=options.method||'GET';
    const execute=()=>handle(url,method,options.body?JSON.parse(options.body):{});
    try{
      // Read and commit within the same origin-wide lock, even across tabs.
      if(method!=='GET'&&navigator.locks)return await navigator.locks.request(KEY,execute);
      return execute();
    }catch(error){return reply({error:error.status?error.message:'No se pudo acceder a los datos locales. Revisa el almacenamiento del navegador.'},error.status||500);}
  };
  function handle(url,method,body){
    const path=url.pathname;
    if(path==='/api/health')return reply({ok:true,version:read().version});
    if(path==='/api/logout'){sessionStorage.setItem('demo-logged-out','1');return reply({ok:true});}
    if(path==='/api/login'){if(body.username!=='demo'||body.password!=='demo')return reply({error:'Acceso demo: usuario demo y contraseña demo.'},401);sessionStorage.removeItem('demo-logged-out');return reply({user});}
    if(sessionStorage.getItem('demo-logged-out'))return reply({error:'Inicia sesión con demo / demo.'},401);
    if(path==='/api/session')return reply({user});
    if(method!=='GET'&&window.demoWasReset())fail('Se restableció la demo en otra pestaña. Recarga antes de guardar.',409);
    if(path==='/api/reset'&&method==='POST'){
      if(body.confirm!=='RESTABLECER')fail('Confirma el restablecimiento de los datos.');
      // Invalida las ediciones abiertas aunque las revisiones iniciales vuelvan a coincidir.
      localStorage.setItem(epochKey,crypto.randomUUID());
      const prefix='inventory-structure-draft-v1-'+user.id;
      for(const key of Object.keys(localStorage)){
        if(key===KEY||key==='hugo.shortcuts.v1'||key===prefix||key.startsWith(prefix+':'))localStorage.removeItem(key);
      }
      challenges.clear();
      return reply({ok:true});
    }
    const db=read();
    if(path==='/api/catalog')return reply({products:db.products,layout:db.layout,empresas:db.empresas,history:db.history,version:db.version});
    if(path==='/api/state')return reply(window.DemoSeed.state(db,month));
    if(path==='/api/inventories/layout'){
      if(method==='POST'){
        if(body.expectedRevision!==db.revision)return reply({error:'La estructura cambió en otra pestaña. Vuelve a abrir el editor.'},409);
        if(!Array.isArray(body.layout)||!Array.isArray(body.empresas))return reply({error:'Estructura inválida.'},400);
        validateLayout(db,body);
        db.layout=body.layout;db.empresas=body.empresas;db.revision++;
        save(db);
      }
      return reply({layout:db.layout,empresas:db.empresas,revision:db.revision});
    }
    if(path==='/api/inventories'&&method==='GET')return reply({runs:window.DemoSeed.details.map(d=>d.run).reverse(),workers:[],empresas:db.empresas});
    const historyMatch=path.match(/^\/api\/inventories\/(demo-inventory-2026-(?:09|10))(?:\/(.*))?$/);
    if(historyMatch&&method==='GET'){
      const detail=window.DemoSeed.details.find(d=>d.run.id===historyMatch[1]);
      if(!historyMatch[2])return reply(detail);
      if(historyMatch[2]==='findings')return reply({rows:[],incorporated:[],layout:db.layout,revision:db.revision,runRevision:1});
      if(historyMatch[2]==='movements')return reply({movements:[],balances:[]});
    }
    if(path==='/api/reports/monthly'&&method==='GET'){
      const detail=window.DemoSeed.details.find(d=>d.run.month===url.searchParams.get('month'));
      if(!detail)return reply({error:'La demo incluye septiembre y octubre de 2026.'},404);
      if(url.searchParams.get('format')==='xlsx')return reply({error:'En esta demo descarga los datos desde Reportes → Analítica → Exportar CSV.'},422);
      const company=url.searchParams.get('companyId');
      const companies=detail.run.empresas.filter(c=>!company||c.id===company);
      if(!companies.length)fail('Empresa no encontrada en este inventario.',404);
      const places=new Set(detail.run.locations.filter(loc=>!company||loc.empresa_id===company).map(loc=>loc.id));
      return reply({month:detail.run.month,companies,rows:detail.rows.filter(r=>places.has(r.locationId)),provisional:false});
    }
    if(path==='/api/inventories/pulse')return reply({ok:true});
    if(path==='/api/backups'&&method==='GET')return reply({enabled:false,activeRun:false,copies:[],folder:'Demo: los cambios se guardan únicamente en este navegador.'});
    if(path==='/api/workers'&&method==='GET')return reply({workers:[],roles:[],permissions:[]});
    if(path==='/api/activity'&&method==='GET')return reply({events:db.history,records:db.history,hasMore:false});
    if(path==='/api/products'&&method==='POST')return addProduct(db,body);
    const match=path.match(/^\/api\/products\/([^/]+)(?:\/([^/]+))?$/);
    if(match)return changeProduct(db,decodeURIComponent(match[1]),match[2],method,body);
    return reply({error:'Esta operación requiere el servidor de escritorio.'},422);
  }
  addEventListener('DOMContentLoaded',()=>{
    document.querySelector('.login-copy').textContent='Acceso de demostración: usuario demo · contraseña demo.';
    document.getElementById('loginUser').value='demo';
  });
})();

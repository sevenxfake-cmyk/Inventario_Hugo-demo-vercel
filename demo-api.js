/* Public, fictional demo. No production database or credentials are used. */
(() => {
  'use strict';
  const KEY = 'inventario-hugo-demo-v2';
  const epochKey=KEY+'-epoch';
  const epoch=localStorage.getItem(epochKey);
  window.demoWasReset=()=>localStorage.getItem(epochKey)!==epoch;
  const user = {id:'demo-admin', name:'Eureka Clean', username:'demo', role:'admin', accessRole:'administrator', roleLabel:'Administrador demo'};
  const month = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Lima',year:'numeric',month:'2-digit'}).format(new Date());
  function seed() { return window.DemoSeed.create(); }
  const keyOf = value => String(value ?? '').trim().replace(/\s+/g,' ').toLocaleUpperCase('es');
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
  function amount(n){
    if(!Number.isFinite(n)||n<0||n>999999999||Math.abs(Math.round(n*100)-n*100)>0.00001)
      fail('Usa cantidades y precios de 0 a 999 999 999 con hasta dos decimales.');
    return Math.round(n*100)/100;
  }
  function productFields(db,body,previous){
    const name=String(body.name??'').trim(),category=String(body.category??'').trim();
    if(!name||!category||name.length>200)fail('Completa el nombre y la categoría del producto.');
    const codes=new Set(db.products.filter(p=>p!==previous).map(p=>keyOf(p.sku)));
    let sku=keyOf(body.sku)||previous?.sku;
    if(!sku){
      for(const event of db.history)codes.add(keyOf(event.sku));
      let index=db.products.length+1;
      do{sku='DEM'+String(index++).padStart(5,'0');}while(codes.has(sku));
    }
    if(sku.length>28||codes.has(keyOf(sku)))fail('El código ya existe o excede los 28 caracteres. Usa otro código.',409);
    return {sku,name,category,stock:amount(body.stock),price:amount(body.price),minStock:amount(body.minStock),image:body.image??previous?.image??''};
  }
  function validateLayout(db,{layout,empresas}){
    const companies=new Set(),names=new Set(),warehouses=new Set(),ids=new Set();
    const products=new Map(db.products.map(p=>[p.id,p]));
    for(const company of empresas){
      if(!company.id||companies.has(company.id)||!keyOf(company.name)||names.has(keyOf(company.name)))fail('Revisa los nombres de las empresas.');
      companies.add(company.id);names.add(keyOf(company.name));
    }
    for(const w of layout){
      const key=JSON.stringify([w.empresa_id,keyOf(w.name)]);
      if(!companies.has(w.empresa_id)||!keyOf(w.name)||warehouses.has(key)||!Array.isArray(w.spaces))
        fail('Cada almacén necesita una empresa y un nombre único dentro de ella.');
      warehouses.add(key);
      const spaces=new Set();
      for(const space of w.spaces){
        space.id ||= 'demo-'+crypto.randomUUID();
        if(ids.has(space.id)||!keyOf(space.name)||spaces.has(keyOf(space.name))||!Array.isArray(space.products))
          fail('Revisa los andamios de '+w.name+'. Cada uno debe tener un nombre distinto.');
        spaces.add(keyOf(space.name));ids.add(space.id);
        if(space.levels!==undefined&&(!Array.isArray(space.levels)||space.levels.some(level=>typeof level!=='string'||!level.trim()||level.length>40)))
          fail('Revisa los niveles de '+space.name+'.');
        const placements=new Set();
        for(const item of space.products){
          const product=products.get(item.productId);
          if(item.productId&&!product)fail('Un producto ya no está en el catálogo. Revisa '+space.name+'.',409);
          if(product)Object.assign(item,{sku:product.sku,name:product.name});
          const placement=JSON.stringify([item.productId||keyOf(item.name),keyOf(item.level)]);
          if(!keyOf(item.name)||!keyOf(item.level)||placements.has(placement))
            fail('Revisa el producto y nivel en '+w.name+' / '+space.name+'. Evita repetir el mismo producto en el mismo nivel.');
          placements.add(placement);
        }
      }
    }
  }
  function record(db,product,type,previousStock,currentStock,note=''){
    db.history.unshift({id:crypto.randomUUID(),date:new Date().toISOString(),workerName:user.name,
      type,productId:product.id,sku:product.sku,name:product.name,previousStock,currentStock,
      difference:Math.round((currentStock-previousStock)*100)/100,note});
  }
  const challenges=new Map();
  function changeProduct(db,id,action,method,body){
    const product=db.products.find(p=>p.id===id);
    if(!product)fail('Producto no encontrado. Actualiza el catálogo.',404);
    const before=product.stock;
    if(action==='delete-challenge'&&method==='POST'){
      if(body.expectedRevision!==product.revision)fail('El producto cambió. Actualiza el catálogo.',409);
      const token=crypto.randomUUID(),code=String(Math.floor(100000+Math.random()*900000));
      const placements=db.layout.reduce((n,w)=>n+w.spaces.reduce((count,s)=>count+s.products.filter(p=>p.productId===id).length,0),0);
      challenges.set(id,{token,code,revision:product.revision,layoutRevision:db.revision,expires:Date.now()+300000});
      return reply({token,code,placements});
    }
    const removing=method==='DELETE'&&!action;
    if(removing||action==='delete-verify'&&method==='POST'){
      const check=challenges.get(id);
      if(!check||check.token!==body.token||check.expires<Date.now()||check.revision!==product.revision||check.layoutRevision!==db.revision)
        fail('La confirmación venció o cambiaron el producto o sus ubicaciones. Vuelve a iniciar el retiro.',409);
      if(!removing){
        if(check.code!==body.code)fail('Código incorrecto.');
        check.verified=true;
        return reply({ok:true});
      }
      if(!check.verified||body.confirm!==true)fail('Confirma el retiro del producto.');
      db.products=db.products.filter(p=>p!==product);
      record(db,product,'Retiro',before,0);
    }else{
      if(body.expectedRevision!==product.revision||body.expectedStock!==before)
        fail('El producto cambió en otra operación. Vuelve a abrirlo para revisar las existencias.',409);
      if(method==='PUT'&&!action){
        Object.assign(product,productFields(db,body,product));
        record(db,product,'Edición',before,product.stock);
      }else if(method==='POST'&&action==='movement'){
        const quantity=amount(body.quantity);
        if(!['Entrada','Salida','Conteo'].includes(body.type)||(!quantity&&body.type!=='Conteo'))fail('Elige un movimiento y una cantidad válida.');
        const next=body.type==='Conteo'?quantity:Math.round((before+(body.type==='Entrada'?quantity:-quantity))*100)/100;
        if(next<0)fail('La salida supera el stock disponible.');
        product.stock=amount(next);
        record(db,product,body.type,before,product.stock,String(body.note||'').trim().slice(0,160));
      }else fail('Operación no disponible.');
      product.revision++;
    }
    let changed=false;
    for(const w of db.layout)for(const space of w.spaces){
      if(removing&&!space.levels&&space.products.some(p=>p.productId===id))
        space.levels=[...new Set(space.products.map(p=>String(p.level)))];
      space.products=space.products.filter(item=>{
        if(item.productId!==id)return true;
        if(removing||item.sku!==product.sku||item.name!==product.name)changed=true;
        Object.assign(item,{sku:product.sku,name:product.name});
        return !removing;
      });
    }
    if(changed)db.revision++;
    save(db);
    challenges.delete(id);
    return reply(removing?{ok:true}:{product});
  }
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
    if(path==='/api/products'&&method==='POST'){
      const product={...productFields(db,body),id:'demo-'+crypto.randomUUID(),revision:1,brand:'SIN MARCA',unit:'UNIDAD',barcode:''};
      db.products.unshift(product);
      record(db,product,'Alta',0,product.stock);
      save(db);
      return reply({product});
    }
    const match=path.match(/^\/api\/products\/([^/]+)(?:\/([^/]+))?$/);
    if(match)return changeProduct(db,decodeURIComponent(match[1]),match[2],method,body);
    return reply({error:'Esta operación requiere el servidor de escritorio.'},422);
  }
  addEventListener('DOMContentLoaded',()=>{
    document.querySelector('.login-copy').textContent='Acceso de demostración: usuario demo · contraseña demo.';
    document.getElementById('loginUser').value='demo';
  });
})();

'use strict';
/* Reglas compartidas por la demo y el servidor. Sin acceso al navegador. */
function inventoryRules({user,save,reply,challenges=new Map()}){
  const keyOf = value => String(value ?? '').trim().replace(/\s+/g,' ').toLocaleUpperCase('es');
  const fail = (message,status=422) => { throw Object.assign(new Error(message),{status}); };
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
  function addProduct(db,body){
      const product={...productFields(db,body),id:'demo-'+crypto.randomUUID(),revision:1,brand:'SIN MARCA',unit:'UNIDAD',barcode:''};
      db.products.unshift(product);
      record(db,product,'Alta',0,product.stock);
      save(db);
      return reply({product});
    }
  return {changeProduct,addProduct,validateLayout,amount,fail,keyOf};
}
if(typeof module!=='undefined')module.exports=inventoryRules;

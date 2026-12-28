// Browser-only views. Stock belongs to the product, never to each shelf it appears on.
function installWebInventory({esc,icon,exportCSV,table,paginate,go}){
  const doc=panelDoc,win=frame.contentWindow,host=$('workspaceContent');
  const fmt=new Intl.NumberFormat('es-PE',{maximumFractionDigits:2});
  const money=new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'});
  const num=n=>fmt.format(n);
  const clean=s=>win.normalizeText(s);
  const short=s=>s.replace(/ · Demo$/i,'');
  const sentence=s=>s.length<5?s:s[0]+s.slice(1).toLocaleLowerCase('es');
  const svg=path=>`<svg viewBox="0 0 24 24" class="icon" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const moon=svg('M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z');
  const theme=doc.querySelector('.top-actions .desktop-theme-toggle');
  theme.innerHTML=moon;
  doc.querySelector('.brand-mark.small').innerHTML='<img src="/assets/eureka.png" width="30" height="45" alt="">';
  doc.querySelector('.side-brand strong').innerHTML='Eureka<b>Clean</b><span>Inventario</span>';
  doc.querySelector('.breadcrumb').insertAdjacentHTML('beforeend','<div class="mobile-logo"><img src="/assets/eureka.png" alt="" width="21" height="32">Eureka<b>Clean</b></div>');
  doc.querySelector('.breadcrumb span').textContent='Panel';
  const quick=doc.createElement('button');
  quick.id='quickSearch';quick.type='button';
  quick.innerHTML=icon('i-search')+'<span>Buscar producto o código</span><kbd>Ctrl K</kbd>';
  quick.setAttribute('aria-label','Buscar producto o código');
  doc.querySelector('.breadcrumb').after(quick);
  const finder=doc.createElement('dialog');
  finder.id='finder';finder.setAttribute('aria-label','Buscar productos');
  doc.body.append(finder);
  const notice=doc.createElement('button');
  notice.id='demoInfo';notice.innerHTML=icon('i-connection')+'<span>Demo local<small>Datos en este navegador</small></span>';
  if(win.teamMode)notice.innerHTML=icon('i-connection')+'<span>Equipo en línea<small>Actualizar existencias</small></span>';
  notice.onclick=()=>win.teamMode&&win.teamAccount?.role!=='admin'?win.refreshState(true).then(()=>win.toast('Datos actualizados.')).catch(e=>win.toast(e.message,true)):go('settings');
  doc.querySelector('.sidebar-bottom').prepend(notice);
  doc.querySelector('.side-footer>div:nth-child(2)>span').textContent='Administrador';
  const username=$('sessionWorkerName');
  const compactName=()=>{if(username.textContent.includes(' · '))username.textContent=username.textContent.split(' · ')[0];};
  new MutationObserver(compactName).observe(username,{childList:true});compactName();
  for(const [key,path] of Object.entries({
    settings:'M3 6h4m4 0h10M3 18h10m4 0h4M9 3v6M15 15v6M3 12h14m3 0h1M18 9v6',
    support:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 5 2l-2 2v1m0 3h.01',
    home:'M3 10l9-7 9 7v10H15v-7H9v7H3z',
    inventory:'M3 5h18v5H3zM3 14h18v5H3zM6 7.5h2m-2 9h2'
  })){
    doc.querySelector('[data-workspace="'+key+'"] svg').outerHTML=svg(path);
  }
  const modes=doc.createElement('div');
  modes.className='catalog-modes';
  modes.innerHTML='<button data-view="list" aria-label="Vista de lista" title="Lista">'+svg('M8 5h13M8 12h13M8 19h13M3 5h.1M3 12h.1M3 19h.1')+'</button><button data-view="grid" aria-label="Vista de fotos" title="Fotos">'+icon('i-grid')+'</button>';
  $('managerCount').after(modes);
  function setMode(mode){
    $('managerRows').classList.toggle('photo-grid',mode==='grid');
    modes.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===mode)));
  }
  let mode='grid';
  try{mode=localStorage.getItem('hugo.catalog')||mode;}catch{}
  setMode(mode);
  modes.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    setMode(b.dataset.view);
    try{localStorage.setItem('hugo.catalog',b.dataset.view);}catch{}
  };
  $('managerBack').onclick=()=>go('home');
  $('openHistoryModal').addEventListener('click',event=>{
    event.stopImmediatePropagation();go('movements');
  },true);
  $('openHistoryModal').title='Ver movimientos';
  $('openPassword').hidden=true;
  const dialog=doc.createElement('dialog');
  dialog.id='stockDialog';dialog.setAttribute('aria-labelledby','moveHeading');doc.body.append(dialog);
  dialog.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  let data,filters={},pageIndex=0,categoryMetric='stock';
  win.addEventListener('storage',e=>{
    if(e.key==='inventario-hugo-demo-v2-epoch'){
      win.toast('La demo se restableció en otra pestaña. Recarga para volver a editar.',true);return;
    }
    if(e.key!==favoriteKey)return;
    try{
      const saved=JSON.parse(e.newValue);
      favorites=Array.isArray(saved)?saved:initialFavorites;
      if($('shelfList'))shelf();
      win.renderProductManager();
    }catch{}
  });
  const matches=(p,q)=>q.split(/\s+/).every(word=>clean(p.name+' '+p.sku).includes(word));
  const status=p=>p.stock===0?'Agotado':p.stock<=p.minStock?'Stock bajo':'Disponible';
  const photo=p=>p.image?`<img class="stock-photo" loading="lazy" alt="" src="${esc(p.image)}">`:`<span class="stock-photo">${icon('i-box')}</span>`;
  const heading=(title,sub,action='')=>`<header class="web-heading"><div><h1>${title}</h1><p>${sub}</p></div>${action}</header>`;
  const newMove=`<button class="web-primary" id="newMove">${icon('i-plus')} Nuevo movimiento</button>`;
  const option=(key,label)=>`<option value="${esc(key)}">${esc(label)}</option>`;
  const link=(key,label)=>`<button class="web-link" data-go="${key}">${label} ${icon('i-arrow')}</button>`;
  host.addEventListener('click',e=>{
    const target=e.target.closest('button');
    if(!target)return;
    if(target.dataset.go)go(target.dataset.go);
    if(target.id==='newMove'||target.dataset.move)movement(target.dataset.move);
    if(target.dataset.stockFilter){
      filters={status:'low'};go('inventory');
    }
  });
  function movement(id){
    let selected=data.products.find(p=>p.id===id),busy=false;
    dialog.innerHTML=`<form data-unsaved-ignore>
      <header><h2 id="moveHeading">Nuevo movimiento</h2><button type="button" class="web-icon" id="moveClose" aria-label="Cerrar">${icon('i-close')}</button></header>
      <label>Producto<input type="search" id="moveFind" placeholder="Buscar por nombre o código" autocomplete="off"></label>
      <div id="moveOptions"></div><div id="moveSelected"></div>
      <div class="move-fields"><label>Operación<select id="moveKind"><option>Entrada</option><option>Salida</option><option value="Conteo">Conteo físico</option></select></label>
      <label>Cantidad<input id="moveAmount" type="number" required min="0.01" step="0.01" max="999999999" inputmode="decimal" placeholder="0"></label></div>
      <label>Nota opcional<input id="moveNote" maxlength="160" placeholder="Motivo o referencia"></label>
      <div id="movePreview" role="status"></div><p id="moveError" role="alert"></p>
      <footer><button type="button" class="web-secondary" id="moveCancel">Cancelar</button><button class="web-primary" id="moveSave">Guardar movimiento</button></footer></form>`;
    const find=$('moveFind'),kind=$('moveKind'),quantity=$('moveAmount'),save=$('moveSave');
    function preview(){
      const count=kind.value==='Conteo';
      quantity.min=count?'0':'0.01';
      const n=quantity.valueAsNumber;
      const after=selected&&(count?n:selected.stock+(kind.value==='Salida'?-n:n));
      save.disabled=busy||!selected||!quantity.validity.valid||after<0||after>999999999;
      $('movePreview').textContent=selected?
        (after<0?'La salida supera las existencias.':(count?'El conteo reemplaza el stock global. ':'')+'Stock actual: '+num(selected.stock)+(Number.isFinite(after)?' → '+num(after):'')):
        'Selecciona un producto para consultar el stock global.';
    }
    function choose(p){
      selected=p;find.value=p.sku;
      $('moveOptions').replaceChildren();
      $('moveSelected').innerHTML=`${photo(p)}<strong>${esc(p.name)}</strong>`;
      preview();quantity.focus();
    }
    find.oninput=()=>{
      if(selected){quantity.value='';$('moveNote').value='';}
      selected=null;$('moveSelected').replaceChildren();preview();
      const q=clean(find.value),list=q?data.products.filter(p=>matches(p,q)).slice(0,7):[];
      $('moveOptions').innerHTML=list.map(p=>`<button type="button">${esc(p.sku)} · ${esc(p.name)}</button>`).join('')||(q?'Sin coincidencias':'');
      $('moveOptions').querySelectorAll('button').forEach((el,i)=>el.onclick=()=>choose(list[i]));
    };
    kind.onchange=quantity.oninput=preview;
    $('moveClose').onclick=$('moveCancel').onclick=()=>{if(!busy)dialog.close();};
    dialog.oncancel=e=>{if(busy)e.preventDefault();};
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault();
      if(save.disabled||busy||!selected)return;
      if(kind.value==='Conteo'&&!win.confirmStockReplacement(selected,quantity.valueAsNumber))return;
      busy=true;save.disabled=true;e.target.inert=true;
      try{
        const result=await desktopApi('/api/products/'+encodeURIComponent(selected.id)+'/movement','POST',{
          type:kind.value,quantity:quantity.valueAsNumber,note:$('moveNote').value,
          expectedRevision:selected.revision,expectedStock:selected.stock
        });
        dialog.close();
        win.toast('Movimiento guardado. Stock actual: '+num(result.product.stock));
        await win.refreshState(true).catch(()=>win.toast('Guardado. Recarga para ver el stock actualizado.',true));
      }catch(error){$('moveError').textContent=error.message;}
      finally{busy=false;e.target.inert=false;preview();}
    };
    dialog.showModal();
    if(selected)choose(selected);else{preview();find.focus();}
  }

  function showFinder(){
    if($('appShell').classList.contains('hidden')||doc.querySelector('dialog[open],.floating-window:not(.hidden)'))return;
    const products=win.currentCatalog();
    finder.innerHTML=`<header>${icon('i-search')}<input type="search" id="quickQuery" placeholder="Nombre o código" aria-label="Nombre o código" autocomplete="off"><button aria-label="Cerrar">${icon('i-close')}</button></header><div id="quickHits"></div>`;
    const input=$('quickQuery'),results=$('quickHits');
    const display=()=>{
      const q=clean(input.value);
      const hits=q?products.filter(p=>matches(p,q)).slice(0,8):products.slice(0,5);
      results.innerHTML=hits.map(p=>`<button>${photo(p)}<span>${esc(p.name)}<small>${esc(p.sku)} · ${money.format(p.price)}</small></span><b>${num(p.stock)} uds.</b>${icon('i-chevron')}</button>`).join('')||'<p>Sin resultados. Prueba con otro código o nombre.</p>';
      results.querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
        finder.close();filters={query:hits[i].sku};pageIndex=0;go('inventory');
      });
    };
    finder.querySelector('header button').onclick=()=>finder.close();
    finder.onkeydown=e=>{
      if(e.key==='Escape'){e.stopPropagation();return;}
      if(e.key==='Enter'&&e.target===input){e.preventDefault();results.querySelector('button')?.click();}
      if(['ArrowDown','ArrowUp'].includes(e.key)){
        e.preventDefault();
        const buttons=[input,...results.querySelectorAll('button')];
        buttons[(buttons.indexOf(doc.activeElement)+(e.key==='ArrowDown'?1:buttons.length-1))%buttons.length].focus();
      }
    };
    input.oninput=display;display();finder.showModal();input.focus();
  }
  quick.onclick=showFinder;
  doc.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();showFinder();}
  });
  function metrics(){
    const {products,layout}=data;
    const items=[
      ['Unidades en stock',num(products.reduce((sum,p)=>sum+p.stock,0)),'inventory'],
      ['Productos',num(products.length),'products'],
      ['Almacenes',num(layout.length),'warehouses'],
      ['Por reponer',num(products.filter(p=>p.stock<=p.minStock).length),'']
    ];
    return `<div class="kpis">${items.map(([title,value,key])=>`
      <button ${key?'data-go="'+key+'"':'data-stock-filter="low"'}><strong>${value}</strong>${title}</button>`).join('')}</div>`;
  }
  function categories(){
    const groups=new Map();
    for(const p of data.products)groups.set(p.category,(groups.get(p.category)||0)+(categoryMetric==='stock'?p.stock:1));
    const sorted=[...groups].sort((a,b)=>b[1]-a[1]);
    const names={'MATERIALES DE LIMPIEZA':'Materiales de limpieza','LIMPIEZA Y DESINFECCION':'Limpieza y desinfección','PAPELERIA Y DESECHABLES':'Papelería y desechables','QUIMICO E INDUSTRIALES':'Químicos e industriales'};
    const high=Math.max(1,...sorted.map(g=>g[1]));
    $('stockBars').innerHTML=sorted.map(([name,value])=>`
      <button class="bar-column" title="${esc(name)} · ${num(value)}">
        <span>${esc(names[name]||sentence(name))}</span><b>${num(value)}</b>
        <span class="bar-track"><span class="bar" style="width:${value/high*100}%"></span></span>
      </button>`).join('')||'<p>Sin categorías</p>';
    $('stockBars').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{
      filters={category:sorted[i][0]};pageIndex=0;go('inventory');
    });
  }
  function warehouses(){
    return `<section class="directory">
      <header><h2>Almacenes</h2>${link('warehouses','Gestionar')}</header>
      ${data.layout.map((w,i)=>{
        const company=data.empresas.find(c=>c.id===w.empresa_id);
        const count=w.spaces.reduce((n,s)=>n+s.products.length,0);
        return `<button data-place="${i}"><span class="aisle">${String(i+1).padStart(2,'0')}</span>
          <span>${esc(w.name)}<small>${esc(short(company?.name||''))}</small></span>
          <b title="Asignaciones">${num(count)}</b>${icon('i-chevron')}</button>`;
      }).join('')||'<p>Sin almacenes</p>'}
    </section>`;
  }
  let selection='all';
  // Initial shortcuts use stable product IDs, even when a code is edited.
  const favoriteKey=win.teamMode?'eureka.team.shortcuts':'hugo.shortcuts.v1';
  const initialFavorites=['prod-729','prod-1270','prod-975','prod-840','prod-2082','prod-96','prod-1555','prod-701','prod-1253'];
  let favorites=win.teamMode?[]:initialFavorites;
  try{
    const saved=JSON.parse(localStorage.getItem(favoriteKey));
    if(Array.isArray(saved))favorites=saved;
  }catch{}
  win.isShortcut=id=>favorites.includes(id);
  win.toggleShortcut=id=>{
    const next=win.isShortcut(id)?favorites.filter(key=>key!==id):[id,...favorites];
    try{localStorage.setItem(favoriteKey,JSON.stringify(next));favorites=next;}
    catch{win.toast('No se pudo guardar el favorito.',true);}
    return win.isShortcut(id);
  };
  function shelf(){
    const latest=new Set(data.history.map(h=>h.productId));
    const index=new Map(data.products.map(p=>[p.id,p]));
    const items=selection==='low'?data.products.filter(p=>p.stock<=p.minStock):
      selection==='recent'?[...latest].map(id=>index.get(id)).filter(Boolean):
      favorites.map(id=>index.get(id)).filter(Boolean);
    const top=selection==='recent'?items.slice(0,10):items;
    $('shelfList').innerHTML=top.length?`
      <div class="shelf-head"><span>Producto</span><span>Precio</span><span>Stock</span><span></span></div>
      ${top.map(p=>`<div class="shelf-line">
        <button class="shelf-item" data-item="${esc(p.sku)}">${photo(p)}<span>${esc(sentence(p.name))}<small>${esc(p.sku)}<em>·</em><span class="shelf-category">${esc(sentence(p.category))}</span><span class="shelf-price">${money.format(p.price)}</span></small></span></button>
        <span>${money.format(p.price)}</span><b class="${p.stock<=p.minStock?'warning':''}">${num(p.stock)}</b>
        <button class="web-icon" title="Registrar movimiento" data-move="${esc(p.id)}" aria-label="Movimiento de ${esc(p.sku)}">${icon('i-arrows')}</button>
      </div>`).join('')}`:`<div class="no-items">${icon(selection==='recent'?'i-history':'i-check')}<p>${selection==='recent'?'Aún no hay cambios en los productos activos.':selection==='low'?'Todos los productos están por encima de su mínimo.':'Usa la estrella en Productos para guardar tus favoritos.'}</p></div>`;
    doc.querySelectorAll('[data-shelf]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.shelf===selection)));
  }
  function home(){
    host.innerHTML=`
      <section class="overview">
        <button class="warehouse-plan" data-go="warehouses" aria-label="Abrir almacenes"><img src="/assets/camion-eureka.webp" alt=""></button>
        <div class="web-heading"><h1>Inventario general</h1></div>
        ${metrics()}
        <div class="overview-actions">${newMove}${link('inventory','Ver existencias')}</div>
      </section>
      <div class="floor">
        <section class="shelf">
          <header><h2>Productos</h2>${link('products','Ver catálogo')}</header>
          <div class="shelf-tabs"><button data-shelf="all">Favoritos</button><button data-shelf="recent">Últimos cambios</button><button data-shelf="low">Por reponer</button></div>
          <div id="shelfList"></div>
        </section>
        <div class="breakdown">
          <section class="category-chart">
            <header><h2>Stock por categoría</h2><select id="categoryMetric" aria-label="Medida del gráfico"><option value="stock">Unidades</option><option value="products">Productos</option></select></header>
            <div id="stockBars"></div>
            <button class="web-link" id="allCategories" aria-expanded="false"></button>
          </section>
          ${warehouses()}
        </div>
      </div>`;
    $('categoryMetric').value=categoryMetric;
    $('categoryMetric').onchange=e=>{categoryMetric=e.target.value;categories();};
    const expand=$('allCategories');
    function toggle(all){
      $('stockBars').classList.toggle('extended',all);
      expand.setAttribute('aria-expanded',String(all));
      expand.textContent=all?'Ver menos':'Ver todas las categorías';
      expand.hidden=$('stockBars').children.length<=5;
    }
    expand.onclick=()=>toggle(expand.getAttribute('aria-expanded')!=='true');
    host.querySelectorAll('[data-shelf]').forEach(b=>b.onclick=()=>{selection=b.dataset.shelf;shelf();});
    host.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>{filters={place:b.dataset.place,placeKey:placeKey(data.layout[Number(b.dataset.place)])};pageIndex=0;go('inventory');});
    $('shelfList').onclick=e=>{
      const item=e.target.closest('[data-item]');
      if(item){filters={query:item.dataset.item};pageIndex=0;go('inventory');}
    };
    categories();toggle(false);shelf();
  }
  function rows(products,full){
    $('stockRows').innerHTML=`<div class="web-scroll"><table class="web-table"><thead><tr>
      <th>Producto</th><th>Categoría</th>${full?'<th>Ubicación</th>':''}<th>Precio</th><th>Stock</th><th>Estado</th><th aria-label="Acciones"></th>
      </tr></thead><tbody>${products.map(p=>`<tr>
      <td><div class="item-name">${photo(p)}<span>${esc(p.name)}<small>${esc(p.sku)}</small></span></div></td>
      <td>${esc(sentence(p.category))}</td>${full?'<td>'+esc(p.places.join(' · ')||'Sin ubicación')+'</td>':''}
      <td>${money.format(p.price)}</td><td><b>${num(p.stock)}</b></td>
      <td><span class="availability ${!p.stock?'zero':p.stock<=p.minStock?'low':''}">${status(p)}</span></td>
      <td><button data-move="${esc(p.id)}" title="Registrar movimiento" class="web-icon" aria-label="Movimiento de ${esc(p.sku)}">${icon('i-arrows')}</button></td>
      </tr>`).join('')}</tbody></table></div>${!products.length?'<p class="no-items">No hay productos que mostrar.</p>':''}`;
  }
  const placeKey=w=>JSON.stringify([w.empresa_id,w.name]);
  function inventory(){
    // El orden puede cambiar en otra pestaña. No reutilizar el índice para otro almacén.
    if(filters.placeKey){
      const index=data.layout.findIndex(w=>placeKey(w)===filters.placeKey);
      filters.place=index<0?'missing':String(index);
    }
    const locations=new Map();
    data.layout.forEach((w,i)=>w.spaces.forEach(s=>s.products.forEach(item=>{
      if(!locations.has(item.productId))locations.set(item.productId,[]);
      locations.get(item.productId).push({index:String(i),label:(data.empresas.find(c=>c.id===w.empresa_id)?.name||'')+' / '+w.name+' / '+s.name+' / Nivel '+item.level});
    })));
    const categories=[...new Set(data.products.map(p=>p.category))].sort();
    host.innerHTML=heading('Existencias','El stock es global. Cada producto se cuenta una vez, aunque tenga varias ubicaciones.',newMove)+`
      <section class="web-card stock-panel">
        <div class="stock-filters">
          <input type="search" id="stockFind" placeholder="Buscar producto o código" aria-label="Producto o código">
          <select id="stockCategory" aria-label="Categoría"><option value="">Todas las categorías</option>${categories.map(c=>option(c,sentence(c))).join('')}</select>
          <select id="stockPlace" aria-label="Almacén"><option value="">Todos los almacenes</option><option value="none">Sin ubicación</option>${data.layout.map((w,i)=>option(i,w.name+' · '+short(data.empresas.find(c=>c.id===w.empresa_id)?.name||''))).join('')}</select>
          <select id="stockFilter" aria-label="Existencias"><option value="">Todos los estados</option><option value="ok">Disponible</option><option value="low">Por reponer</option><option value="zero">Agotado</option></select>
        </div><header><span id="stockTotal" role="status"></span><button class="web-link" id="stockExport">Exportar CSV</button></header>
        <div id="stockRows"></div>
        <footer class="stock-pages"><button class="web-secondary" id="stockPrev">Anterior</button><span id="pageInfo"></span><button class="web-secondary" id="stockNext">Siguiente</button></footer>
      </section>`;
    const controls={query:$('stockFind'),category:$('stockCategory'),place:$('stockPlace'),status:$('stockFilter')};
    if(filters.place==='missing')controls.place.add(new win.Option('Almacén ya no disponible','missing'));
    if(filters.category&&!categories.includes(filters.category))controls.category.add(new win.Option(filters.category+' (sin productos)',filters.category));
    const draw=()=>{
      const {query,category,place,status:filter}=filters;
      const found=data.products.filter(p=>{
        const places=locations.get(p.id)||[];
        if(place==='none'?places.length:place&&!places.some(l=>l.index===place))return false;
        if(category&&p.category!==category||query&&!matches(p,clean(query)))return false;
        return !filter||(filter==='low'?p.stock<=p.minStock:filter==='zero'?p.stock===0:p.stock>p.minStock);
      }).map(p=>({...p,places:(locations.get(p.id)||[]).map(l=>l.label)}));
      const pages=Math.max(1,Math.ceil(found.length/15));
      pageIndex=Math.max(0,Math.min(pages-1,pageIndex));
      rows(found.slice(pageIndex*15,pageIndex*15+15),true);
      $('stockTotal').textContent=num(found.length)+(found.length===1?' producto':' productos');
      $('pageInfo').textContent=(pageIndex+1)+' / '+pages;
      $('stockPrev').disabled=!pageIndex;$('stockNext').disabled=pageIndex===pages-1;
      $('stockExport').disabled=!found.length;
      $('stockExport').onclick=()=>exportCSV('existencias',['Código','Producto','Categoría','Ubicaciones','Precio','Stock global','Mínimo','Estado'],found.map(p=>[p.sku,p.name,p.category,p.places.join(' | '),p.price,p.stock,p.minStock,status(p)]));
    };
    for(const [key,input] of Object.entries(controls)){
      input.value=filters[key]||'';
      input.oninput=()=>{
        filters[key]=input.value;
        if(key==='place')filters.placeKey=data.layout[input.value]?placeKey(data.layout[input.value]):null;
        pageIndex=0;draw();
      };
    }
    $('stockPrev').onclick=()=>{pageIndex--;draw();win.scrollTo(0,0);};
    $('stockNext').onclick=()=>{pageIndex++;draw();win.scrollTo(0,0);};
    draw();
  }
  function movements(){
    host.innerHTML=heading('Movimientos',win.teamMode?'Historial de cambios del equipo.':'Historial de cambios del catálogo en este navegador.',newMove)+`
      <section class="web-card stock-panel"><header>
      <input id="logSearch" type="search" aria-label="Filtrar movimientos" placeholder="Producto, código o tipo">
      <button class="web-link" id="logExport">Exportar CSV</button></header>
      <div id="logRows"></div></section>`;
    function draw(){
      const q=clean($('logSearch').value);
      const headers=['Fecha (Lima)','Operación','Código','Producto','Antes','Después','Responsable','Nota'];
      const records=data.history.filter(h=>clean([h.name,h.sku,h.type].join(' ')).includes(q)).map(h=>[
        new Date(h.date).toLocaleString('es-PE',{timeZone:'America/Lima'}),h.type,h.sku,h.name,h.previousStock,h.currentStock,h.workerName,h.note
      ]);
      $('logRows').innerHTML=records.length?table(headers,records):`<div class="no-items">${icon('i-history')}<h2>${q?'Sin coincidencias':'Aún no hay movimientos'}</h2><p>${q?'Prueba otro nombre o código.':'Registra una entrada, salida o conteo para ver el cambio de stock aquí.'}</p></div>`;
      paginate($('logRows'));
      $('logExport').disabled=!records.length;
      $('logExport').onclick=()=>exportCSV('movimientos',headers,records);
    }
    $('logSearch').oninput=()=>{filters.log=$('logSearch').value;draw();};
    $('logSearch').value=filters.log||'';draw();
  }
  function settings(){
    if(win.teamMode){renderTeamSettings({host,doc,win,esc,theme,heading});return;}
    host.innerHTML=heading('Configuración','Preferencias de este navegador.')+
      '<div class="web-card web-info"><h2>Inventario de equipo</h2><p>Accede con tu cuenta al inventario compartido. El contenido de esta demo se mantiene en este navegador.</p><a class="web-primary" target="_top" href="/?equipo">Abrir inventario de equipo →</a></div>'+`
      <div class="web-card web-info"><h2>Apariencia</h2><p>Elige el tema de la aplicación.</p>
        <button class="web-secondary" id="themeChoice">Cambiar tema</button></div>
      <div class="web-card web-info"><h2>Datos de demostración</h2>
        <p>Los cambios solo se guardan en este navegador. Restablecer elimina las ediciones, los movimientos y el borrador de almacenes. Vuelve al catálogo y los ejemplos de septiembre y octubre de 2026.</p>
        <button class="web-secondary" id="resetDemo">Restablecer demo</button></div>`;
    $('themeChoice').onclick=()=>theme.click();
    $('resetDemo').onclick=async()=>{
      const answer=win.prompt('Esto borrará los cambios, movimientos, favoritos y borradores de todas las pestañas en este navegador. Escribe RESTABLECER para continuar.');
      if(answer===null)return;
      if(answer.trim()!=='RESTABLECER'){win.toast('Se conservaron los datos. Para restablecer escribe RESTABLECER.',true);return;}
      try{
        await desktopApi('/api/reset','POST',{confirm:answer.trim()});
        win.InventoryFormGuard.reset();
        location.reload();
      }catch(error){win.toast(error.message,true);}
    };
  }
  function support(){
    if(win.teamMode){
      host.innerHTML=heading('Ayuda','Inventario compartido de Eureka Clean')+'<div class="web-card web-info"><h2>Movimientos de stock</h2><p>Una entrada suma, una salida resta y un conteo reemplaza el total de todas las ubicaciones. Revisa el saldo antes de guardar. Si otro usuario cambió el producto, vuelve a consultarlo antes de registrar la operación.</p><h2>Datos de equipo</h2><p>Los cambios guardados se comparten por internet. Los borradores de almacenes quedan en el navegador de su autor. Se hacen respaldos diarios de los datos guardados. El administrador puede revisarlos en Configuración.</p></div>';
      return;
    }
    host.innerHTML=heading('Ayuda','Guía rápida del inventario de demostración.')+`<div class="workspace-help">
      <details open><summary>¿Cómo registro un movimiento?</summary><p>En Inicio elige Nuevo movimiento. Selecciona un producto y registra la cantidad. Una entrada suma, una salida resta y el conteo físico reemplaza el stock global por la cantidad contada, incluso si es cero.</p></details>
      <details><summary>¿Dónde edito los productos?</summary><p>En Productos toca la estrella para añadir o quitar favoritos del inicio. Abre el menú de cada producto para editarlo o retirarlo. Al crear un producto puedes dejar el código vacío para generar uno. En Almacenes asigna productos por andamio y nivel.</p></details>
      <details><summary>¿Cómo creo andamios y descargo el conteo?</summary><p>En Almacenes abre un almacén y elige Nuevo andamio. Indica el nombre inicial, cuántos andamios necesitas y sus niveles. Revisa la numeración, crea los andamios y pulsa Guardar estructura. Abre cada nivel para asignarle productos.</p><p>El botón Excel de cada andamio descarga solo sus productos y niveles. La cantidad queda en blanco para el conteo físico. Si hay cambios sin guardar, el archivo se identifica como borrador. Para la estructura completa usa Almacén (CSV).</p></details>
      <details><summary>¿Cómo interpreto el resumen?</summary><p>Por reponer incluye productos en el mínimo o por debajo. El listado de almacenes muestra cuántas asignaciones hay en sus niveles. El stock global se suma una sola vez por producto.</p></details>
      <details><summary>¿Cómo consulto los inventarios cerrados?</summary><p>En Analítica elige el período, la empresa o el almacén. Aplica los filtros y exporta el detalle en CSV. Los ejemplos de septiembre y octubre de 2026 se conservan aunque edites el catálogo.</p></details>
      <details><summary>¿Dónde se guardan los cambios?</summary><p>La demo guarda datos ficticios en este navegador. No se sincronizan con otros equipos. El acceso de prueba es demo / demo. La gestión de personal, la APK y las sesiones de conteo compartidas requieren el servidor de escritorio.</p></details>
    </div>`;
  }
  const views={home,inventory,movements,settings,support};
  async function render(key,valid){
    if(key!=='inventory'){filters={};pageIndex=0;}
    const result=await desktopApi('/api/catalog');
    if(!valid())return;
    data=result;
    views[key]();
  }
  win.addEventListener('catalog-updated',async e=>{
    const route=currentPage,key=route?.slice(4);
    if(!data||data.version===e.detail||!['home','inventory','movements'].includes(key))return;
    try{
      const latest=await desktopApi('/api/catalog');
      if(currentPage!==route)return;
      data=latest;views[key]();
    }
    catch(error){win.toast(error.message,true);}
  });
  return {render};
}

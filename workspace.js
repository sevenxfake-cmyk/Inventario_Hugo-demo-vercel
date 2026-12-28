// Browser-only views. Stock belongs to the product, never to each shelf it appears on.
function installWebInventory({esc,icon,exportCSV,table,paginate,go}){
  const doc=panelDoc,win=frame.contentWindow,host=$('workspaceContent');
  const fmt=new Intl.NumberFormat('es-PE',{maximumFractionDigits:2});
  const money=new Intl.NumberFormat('es-PE',{style:'currency',currency:'PEN'});
  const num=n=>fmt.format(n);
  const clean=s=>win.normalizeText(s);
  const short=s=>s.replace(/ · Demo$/i,'');
  const sentence=s=>s.length<5?s:s[0]+s.slice(1).toLocaleLowerCase('es');
  const colors=['#5366ed','#14b69c','#ffb549','#9869ed','#ee7185','#43a4ed'];
  const svg=path=>`<svg viewBox="0 0 24 24" class="icon" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const moon=svg('M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z');
  const alertIcon=svg('M10.3 4 2 18a2 2 0 0 0 1.7 3h16.6a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0ZM12 9v4m0 4h.01');
  const layers=svg('m12 3 10 5-10 5L2 8 12 3Zm-10 9 10 5 10-5M2 16l10 5 10-5');
  const theme=doc.querySelector('.top-actions .desktop-theme-toggle');
  theme.innerHTML=moon;
  doc.querySelector('.side-brand strong').innerHTML='Inventario<span>Hugo</span>';
  doc.querySelector('.top-actions').insertAdjacentHTML('afterbegin','<span class="demo-chip">Demo local</span>');
  doc.querySelector('.breadcrumb span').textContent='Mi espacio';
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
      if(save.disabled||busy)return;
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

  function metrics(){
    const {products,layout}=data;
    const stats=[
      ['Productos',num(products.length),icon('i-box'),'products'],
      ['Unidades en stock',num(products.reduce((sum,p)=>sum+p.stock,0)),layers,'inventory'],
      ['Almacenes',num(layout.length),icon('i-warehouse'),'warehouses'],
      ['Por reponer',num(products.filter(p=>p.stock<=p.minStock).length),alertIcon,'']
    ];
    return `<div class="kpis">${stats.map(([title,value,symbol,key])=>`
      <button class="web-card" ${key?'data-go="'+key+'"':'data-stock-filter="low"'}>
        <span class="metric-icon">${symbol}</span><span>${title}<strong>${value}</strong></span>${icon('i-chevron')}
      </button>`).join('')}</div>`;
  }
  function categories(){
    const groups=new Map();
    for(const p of data.products)groups.set(p.category,(groups.get(p.category)||0)+(categoryMetric==='stock'?p.stock:1));
    const sorted=[...groups].sort((a,b)=>b[1]-a[1]);
    const names={'MATERIALES DE LIMPIEZA':'Materiales','LIMPIEZA Y DESINFECCION':'Limpieza','PAPELERIA Y DESECHABLES':'Papelería','QUIMICO E INDUSTRIALES':'Químicos'};
    const bars=sorted.slice(0,6);
    if(sorted.length>6)bars.push(['Resto',sorted.slice(6).reduce((sum,g)=>sum+g[1],0)]);
    const high=Math.max(1,...bars.map(g=>g[1]));
    const magnitude=10**Math.floor(Math.log10(high/4));
    const step=Math.max(1,Math.ceil(high/4/magnitude)*magnitude);
    const ticks=[4,3,2,1,0].map(i=>`<span>${num(step*i)}</span>`).join('');
    $('stockBars').innerHTML=`<div class="bar-axis">${ticks}</div><div class="bar-plot">${bars.map(([name,value])=>`
      <div class="bar-column" title="${esc(name)} · ${num(value)}">
        <div class="bar" style="--length:${value/(step*4)*100}%;height:var(--length)"><b>${num(value)}</b></div>
        <span>${esc(names[name]||sentence(name))}</span>
      </div>`).join('')}</div>`;
  }
  function warehouses(){
    const places=data.layout.map(w=>({name:w.name,company:data.empresas.find(c=>c.id===w.empresa_id)?.name,
      count:w.spaces.reduce((n,s)=>n+s.products.length,0)}));
    const total=places.reduce((n,w)=>n+w.count,0);
    let angle=0;
    const slices=places.map((w,i)=>{
      const start=angle;
      angle+=total?w.count/total*360:0;
      return colors[i%colors.length]+' '+start+'deg '+angle+'deg';
    });
    return `<section class="web-card distribution">
      <header><h2>Productos por almacén</h2>${link('warehouses','Ver todos')}</header>
      <div class="ring-area">
        <div class="ring" style="background:${total?'conic-gradient('+slices.join(',')+')':'var(--line)'}">
          <div><strong>${num(total)}</strong>Asignaciones</div>
        </div>
        <div class="ring-list">${places.map((w,i)=>`<div title="${esc(w.company)}"><i style="background:${colors[i%colors.length]}"></i><span>${esc(w.name)}</span><b>${num(w.count)}</b></div>`).join('')||'Sin almacenes'}</div>
      </div></section>`;
  }
  function home(){
    host.innerHTML=heading('Resumen general','Stock global de '+data.empresas.length+' empresas · Datos de demostración',newMove)+metrics()+`
      <div class="chart-pair">
        <section class="web-card category-chart"><header><h2>Stock por categoría</h2>
          <select id="categoryMetric" aria-label="Medida del gráfico"><option value="stock">Unidades</option><option value="products">Productos</option></select></header>
          <div id="stockBars"></div>
        </section>${warehouses()}
      </div>
      <section class="web-card stock-panel">
        <header><h2>Productos en stock</h2>${link('inventory','Ver existencias')}</header>
        <div id="stockRows"></div>
      </section>`;
    $('categoryMetric').value=categoryMetric;
    $('categoryMetric').onchange=e=>{categoryMetric=e.target.value;categories();};
    categories();rows(data.products.filter(p=>p.stock>0).slice(0,6),false);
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
  function inventory(){
    const locations=new Map();
    data.layout.forEach((w,i)=>w.spaces.forEach(s=>s.products.forEach(item=>{
      if(!locations.has(item.productId))locations.set(item.productId,[]);
      locations.get(item.productId).push({index:String(i),label:w.name+' / '+s.name+' / Nivel '+item.level});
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
      input.oninput=()=>{filters[key]=input.value;pageIndex=0;draw();};
    }
    $('stockPrev').onclick=()=>{pageIndex--;draw();win.scrollTo(0,0);};
    $('stockNext').onclick=()=>{pageIndex++;draw();win.scrollTo(0,0);};
    draw();
  }
  function movements(){
    host.innerHTML=heading('Movimientos','Historial de cambios del catálogo en este navegador.',newMove)+`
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
    host.innerHTML=heading('Configuración','Preferencias de este navegador.')+`
      <div class="web-card web-info"><h2>Apariencia</h2><p>Elige el tema de la aplicación.</p>
        <button class="web-secondary" id="themeChoice">Cambiar tema</button></div>
      <div class="web-card web-info"><h2>Datos de demostración</h2>
        <p>Los cambios solo se guardan en este navegador. Restablecer elimina las ediciones, los movimientos y el borrador de almacenes. Vuelve al catálogo y los ejemplos de septiembre y octubre de 2026.</p>
        <button class="web-secondary" id="resetDemo">Restablecer demo</button></div>`;
    $('themeChoice').onclick=()=>theme.click();
    $('resetDemo').onclick=async()=>{
      if(!confirm('¿Descartar todos los cambios locales de la demo y recuperar los ejemplos originales?'))return;
      const reset=()=>{
        localStorage.removeItem('inventario-hugo-demo-v2');
        localStorage.removeItem('inventory-structure-draft-v1-demo-admin');
      };
      if(navigator.locks)await navigator.locks.request('inventario-hugo-demo-v2',reset);else reset();
      win.InventoryFormGuard.reset();
      location.reload();
    };
  }
  function support(){
    host.innerHTML=heading('Ayuda','Guía rápida del inventario de demostración.')+`<div class="workspace-help">
      <details open><summary>¿Cómo registro un movimiento?</summary><p>En Inicio elige Nuevo movimiento. Selecciona un producto y registra la cantidad. Una entrada suma, una salida resta y el conteo físico reemplaza el stock global por la cantidad contada, incluso si es cero.</p></details>
      <details><summary>¿Dónde edito los productos?</summary><p>En Productos usa el menú de cada fila para editar o retirar. Al crear un producto puedes dejar el código vacío para generar uno. En Almacenes asigna productos por andamio y nivel.</p></details>
      <details><summary>¿Cómo interpreto el resumen?</summary><p>Por reponer incluye productos en el mínimo o por debajo. El gráfico por almacén incluye cada asignación de producto a un nivel. El stock global se suma una sola vez por producto.</p></details>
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

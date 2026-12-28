const assert = require('node:assert/strict');

module.exports = async function verifyWorkspace(browser, url) {
  const context = await browser.newContext({viewport:{width:1366,height:900}});
  const errors = [];
  const open = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    const client = page.frameLocator('#inventoryFrame');
    await client.locator('#newMove').waitFor();
    return {page, client, api: (path, method='GET', body) => page.evaluate(
      async args => {
        try { return await document.getElementById('inventoryFrame').contentWindow.api(...args); }
        catch(error) {return {status:error.status, error:error.message};}
      }, [path,method,body])};
  };
  try {
    const {page, client, api} = await open();
    const second = await open();
    const click = selector => client.locator(selector).first().click();
    await click('[data-workspace=products]');
    await click('[data-view=list]');
    await click('[data-view=grid]');
    assert(await client.locator('#managerRows.photo-grid').isVisible());
    await click('.pin-button');
    await click('[data-workspace=home]');
    await client.locator('[data-item="UNI00002"]').waitFor();
    await click('#quickSearch');
    await client.locator('#quickQuery').fill('UNI00002');
    await client.locator('#quickQuery').press('Enter');
    assert.equal(await client.locator('#stockTotal').innerText(),'1 producto');
    await click('[data-workspace=home]');
    await click('.bar-column');
    assert.notEqual(await client.locator('#stockCategory').inputValue(),'');
    await click('[data-workspace=home]');
    await click('[data-place="0"]');
    assert.equal(await client.locator('#stockPlace').inputValue(),'0');
    console.log('OK · favoritos, catálogo, búsqueda global y navegación por categoría y almacén');
    const path = '/api/products/prod-1';
    const post = (operation,params) => api(path+operation,'POST',params);
    const snapshot = () => api('/api/catalog');
    const starting = (await snapshot()).products[0];
    const expected = {expectedStock:starting.stock, expectedRevision:starting.revision};
    assert.equal(starting.id,'prod-1');
    assert.equal((await api('/api/products','POST',{...starting,sku:' uni00002 '})).status,409);
    assert.equal((await api('/api/products','POST',{...starting,sku:'NEW',price:-1})).status,422);
    assert.equal((await post('/movement',{...expected,type:'Salida',quantity:starting.stock+1})).status,422);
    assert.equal((await post('/movement',{...expected,type:'Entrada',quantity:0.001})).status,422);
    const movement = {...expected,type:'Entrada',quantity:1.25};
    const writes = await Promise.all([post('/movement',movement),second.api(path+'/movement','POST',movement)]);
    assert.equal(writes.filter(r=>r.status===409).length,1);
    assert.equal((await snapshot()).history.length,1);
    assert.equal((await api(path,'PUT',{...starting,...expected})).status,409);
    console.log('OK · duplicados, importes inválidos, sobregiro y edición concurrente en dos pestañas');
    await second.page.close();
    await page.reload();
    await click('#newMove');
    await client.locator('#moveFind').fill(starting.sku);
    await click('#moveOptions button');
    await client.locator('#moveKind').selectOption('Salida');
    await client.locator('#moveAmount').fill('9999');
    assert(await client.locator('#moveSave').isDisabled());
    await client.locator('#moveKind').selectOption('Conteo');
    await client.locator('#moveAmount').fill('0');
    await click('#moveSave');
    await client.locator('#stockDialog').waitFor({state:'hidden'});
    await client.locator('[data-stock-filter] strong').filter({hasText:/^1$/}).waitFor();
    const db=await snapshot();
    assert.equal(db.history[0].previousStock,starting.stock+1.25);
    assert.equal(db.products[0].stock,0);
    await click('[data-stock-filter]');
    assert.equal(await client.locator('#stockTotal').innerText(),'1 producto');
    await click('[data-workspace=movements]');
    await client.locator('#logRows tbody tr').first().waitFor();
    assert.equal(await client.locator('#logRows tbody tr').count(),2);
    const csv=page.waitForEvent('download');
    await click('#logExport');
    assert.equal((await csv).suggestedFilename(),'movimientos.csv');
    console.log('OK · conteo en cero, alertas, historial y descarga');
    const current=db.products[0];
    const update=await api(path,'PUT',{...current,expectedStock:0,expectedRevision:current.revision,sku:'TEST-1',name:'Prueba'});
    const layout=await api('/api/inventories/layout');
    const structure=layout.layout[0].spaces[0];
    assert.equal(structure.products[0].sku,'TEST-1');
    structure.products.push(structure.products[0]);
    assert.equal((await api('/api/inventories/layout','POST',{...layout,expectedRevision:layout.revision})).status,422);
    const {code,token}=await post('/delete-challenge',{expectedRevision:update.product.revision});
    assert.equal((await api(path,'DELETE',{token,confirm:true})).status,422);
    assert.equal((await post('/delete-verify',{token,code:'erróneo'})).status,422);
    assert.equal((await post('/delete-verify',{token,code})).ok,true);
    assert.equal((await api(path,'DELETE',{token,confirm:true})).ok,true);
    const result=await snapshot();
    assert(!result.layout[0].spaces[0].products.some(p=>p.productId===current.id));
    assert.equal(result.history[0].type,'Retiro');
    assert.equal((await api('/api/inventories/demo-inventory-2026-10')).rows[0].sku,starting.sku);
    console.log('OK · sincronización de andamios, retiro en dos pasos e históricos inmutables');
    await page.setViewportSize({width:390,height:844});
    for(const section of ['home','products','warehouses','inventory','movements','analytics','reports','settings','support']){
      await click('#toggleSidebar');
      await click('[data-workspace="'+section+'"]');
      await client.locator('.web-heading:visible, #productManager:visible, #warehouseEditor:visible, #analysisResults table:visible').first().waitFor();
      assert(await client.locator('body').evaluate(el=>el.scrollWidth<=el.clientWidth),section);
      if(section==='home')assert(await client.locator('.bar').first().evaluate(el=>el.offsetWidth>0));
    }
    await click('.top-actions .desktop-theme-toggle');
    await client.locator('html[data-desktop-theme=dark]').waitFor();
    assert.deepEqual(errors,[]);
    console.log('OK · navegación móvil en nueve secciones, gráficos y tema oscuro');
  } finally { await context.close(); }
};

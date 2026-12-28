const assert=require('node:assert/strict');
const fs=require('node:fs');

module.exports=async function verifySafety(browser,url){
  const context=await browser.newContext({viewport:{width:1366,height:900}});
  const errors=[];
  async function open(){
    const page=await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(url);
    const frame=page.frameLocator('#inventoryFrame');
    const find=selector=>frame.locator(selector).first();
    const click=selector=>find(selector).click();
    const go=key=>click('[data-workspace='+key+']');
    const api=(path,method='GET',body)=>page.evaluate(async args=>{
      try{return await document.getElementById('inventoryFrame').contentWindow.api(...args);}
      catch(e){return {status:e.status};}
    },[path,method,body]);
    await find('#newMove').waitFor();
    return {page,find,click,go,api};
  }
  try{
    const a=await open(),b=await open();
    const {page,find,click,go,api}=a;
    const structure='/api/inventories/layout';
    const product='/api/products/prod-1';
    const catalog=()=>api('/api/catalog');
    const original=(await catalog()).products[0];
    await go('products');
    await click('.manager-menu summary');
    await click('.manager-menu [data-action-tone=info]');
    await find('#stock').fill('0');
    page.once('dialog',d=>d.dismiss());
    await click('#saveProduct');
    assert(await find('#productWindow').isVisible());
    assert.equal((await catalog()).products[0].stock,original.stock);
    await find('#stock').fill(String(original.stock));
    await click('#closeProductModal');
    await go('movements');
    await click('#newMove');
    await find('#moveFind').fill(original.sku);
    await click('#moveOptions button');
    await find('#moveAmount').fill('200');
    await find('#moveNote').fill('Primer producto');
    await find('#moveFind').fill('UNI00003');
    await click('#moveOptions button');
    assert.equal(await find('#moveAmount').inputValue(),'');
    assert.equal(await find('#moveNote').inputValue(),'');
    assert(await find('#moveSave').isDisabled());
    await click('#moveCancel');
    console.log('OK · protección del stock al editar y cambio de producto en un movimiento');

    const challenge=await api(product+'/delete-challenge','POST',{expectedRevision:original.revision});
    assert.equal(challenge.placements,1);
    await api(product+'/delete-verify','POST',challenge);
    await go('inventory');
    await find('#stockPlace').selectOption('0');
    const layout=await b.api(structure);
    layout.layout.shift();
    await b.api(structure,'POST',{...layout,expectedRevision:layout.revision});
    assert.equal((await api(product,'DELETE',{token:challenge.token,confirm:true})).status,409);
    await find('body').evaluate(body=>body.ownerDocument.defaultView.refreshState(true));
    await find('#stockPlace option[value=missing]').waitFor({state:'attached'});
    assert.equal(await find('#stockPlace').inputValue(),'missing');
    assert(await find('#stockExport').isDisabled());
    console.log('OK · el retiro y el filtro no se aplican a ubicaciones que cambiaron en otra pestaña');

    for(const tab of [a,b]){
      await tab.go('warehouses');
      await tab.click('.warehouse-overview .editor-warehouse-choice');
      await tab.click('.editor-space-tile .editor-warehouse-choice');
    }
    const edit='.editor-space-identity input';
    const drafts=()=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('inventory-structure-draft-v1-')).map(k=>JSON.parse(localStorage[k]).layout[0].spaces[0].name));
    await find(edit).fill('Borrador A');
    await b.click('.editor-level-card summary');
    assert.deepEqual(await drafts(),['Borrador A']);
    await b.find(edit).fill('Borrador B');
    assert.deepEqual((await drafts()).sort(),['Borrador A','Borrador B']);
    const c=await open();
    await c.go('warehouses');
    await c.click('.discard-draft');
    await c.click('#runDecisionCancel');
    assert.equal((await drafts()).length,2);
    await c.click('.view-saved');
    await c.click('.warehouse-map .editor-add-warehouse');
    await c.find('#editorWarehouseWindow').waitFor();
    await c.click('#editorWarehouseCancel');
    await c.page.close();
    await click('#warehouseEditorSave');
    await find('#warehouseEditorSave:enabled').waitFor();
    assert.deepEqual(await drafts(),['Borrador B']);
    await b.click('#warehouseEditorSave');
    await b.find('#warehouseEditorError button').waitFor();
    assert.equal((await api(structure)).layout[0].spaces[0].name,'Borrador A');
    assert.deepEqual(await drafts(),['Borrador B']);
    console.log('OK · borradores independientes, cancelación y conflicto de versiones');

    await go('reports');
    await find('#analysisFrom').fill('2026-10');
    await find('#analysisTo').fill('2026-10');
    await find('#analysisSearch').fill(original.sku);
    await click('[data-analysis-tab=products]');
    await find('#analysisExport:enabled').waitFor();
    const file=page.waitForEvent('download');
    await click('#analysisExport');
    const csv=fs.readFileSync(await (await file).path(),'utf8').trim().split(/\r?\n/);
    assert.equal(csv.length,2);
    assert(csv[1].includes('2026-10')&&csv[1].includes(original.sku)&&csv[1].includes('"0"'));
    await go('analytics');
    await find('#analysisFrom').fill('2026-10');
    await find('#analysisTo').fill('2026-09');
    await click('#analysisFilters button[type=submit]');
    assert(await find('#analysisExport').isDisabled());
    assert.equal(await page.frameLocator('#inventoryFrame').locator('#analysisResults tr').count(),0);
    console.log('OK · histórico filtrado con cero contado e intervalo inválido sin descarga');

    await go('settings');
    page.once('dialog',d=>d.accept('NO'));
    await click('#resetDemo');
    assert.equal((await drafts()).length,1);
    page.once('dialog',d=>d.accept('RESTABLECER'));
    await Promise.all([page.waitForEvent('load'),click('#resetDemo')]);
    await find('#newMove').waitFor();
    assert.equal((await catalog()).layout.length,4);
    assert.equal((await drafts()).length,0);
    assert.equal((await b.api(product+'/movement','POST',{type:'Entrada',quantity:1,
      expectedRevision:original.revision,expectedStock:original.stock})).status,409);
    await b.find(edit).fill('Pestaña antigua');
    assert.equal((await drafts()).length,0);
    assert.deepEqual(errors,[]);
    console.log('OK · restablecimiento explícito sin reescritura desde pestañas antiguas');
  }finally{await context.close();}
};

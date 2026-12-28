async function renderTeamSettings({host,doc,win,esc,theme,heading}){
  host.innerHTML=heading('Equipo y respaldos','Administración del inventario compartido.')+'<div id="teamAdmin" class="team-admin">Consultando las copias privadas…</div>';
  const root=doc.getElementById('teamAdmin');
  const call=(action,body)=>win.api('/api/'+action,body?'POST':'GET',body);
  const date=value=>new Date(value).toLocaleString('es-PE',{timeZone:'America/Lima',dateStyle:'medium',timeStyle:'short'});
  const reload=()=>renderTeamSettings({host,doc,win,esc,theme,heading});
  const busy=async action=>{
    if(root.inert)return;
    root.inert=true;
    try{await action();}catch(error){win.toast(error.message,true);}
    finally{root.inert=false;}
  };
  const find=sel=>root.querySelector(sel);
  try{
    const info=await call('team-info');
    if(!root.isConnected)return;
    root.innerHTML=`
      <section class="web-card web-info"><h2>Accesos del equipo</h2>
        <p>Los operadores consultan existencias y registran movimientos. Solo el administrador edita el catálogo y los almacenes.</p>
        ${info.accounts.map((account,i)=>`<div class="team-row"><span><strong>${esc(account.name)}</strong><small>${esc(account.username)} · ${account.admin?'Administrador':'Operador'}</small></span>${account.admin?'':`<button class="web-secondary" data-revoke="${i}">Retirar acceso</button>`}</div>`).join('')}
        <form id="accountForm" autocomplete="off">
          <label>Nombre<input required maxlength="70" name="name"></label>
          <label>Usuario<input required minlength="3" maxlength="48" name="username" autocomplete="off"></label>
          <label>Contraseña<input required type="password" name="password" minlength="12" maxlength="128" autocomplete="new-password" placeholder="Mínimo 12 caracteres"></label>
          <button class="web-primary">Crear operador</button>
        </form>
      </section>
      ${info.canImport?'<section class="web-card web-info"><h2>Preparar el inventario</h2><p>Empieza con el catálogo en cero, importa los datos guardados en este navegador o crea productos manualmente. La importación solo está disponible mientras la base esté vacía. La demo incluye cantidades ficticias.</p><div class="team-actions"><button class="web-primary" id="zeroStock">Cargar catálogo con stock en cero</button><button class="web-secondary" id="importLocal">Importar datos locales</button></div></section>':''}
      <section class="web-card web-info"><h2>Copias de seguridad</h2>
        <p>Copia diaria programada entre las 3 y las 4 a. m. de Lima. Se conservan 30 días. Incluyen productos, ubicaciones y movimientos guardados. Las cuentas y los borradores quedan fuera de las copias.</p>
        <div class="team-actions"><button class="web-primary" id="snapshotNow">Crear copia ahora</button><button class="web-secondary" id="reloadTeam">Actualizar lista</button></div>
        ${info.copies.map((copy,i)=>`<div class="team-row"><span><strong>${esc(date(copy.date))}</strong><small>${Math.ceil(copy.size/1024)} KB · ${esc(copy.path.slice(43,-45).replaceAll('-',' '))}</small></span><div class="team-actions">
          <button class="web-secondary" data-download="${i}">Descargar</button><button class="web-secondary" data-restore="${i}">Restaurar</button>
        </div></div>`).join('')||'<p>Todavía no hay copias disponibles.</p>'}
      </section>
      <section class="web-card web-info"><h2>Preferencias</h2><button class="web-secondary" id="themeChoice">Cambiar tema</button></section>`;
    find('#themeChoice').onclick=()=>theme.click();
    function checkDraft(){
      if(win.InventoryFormGuard.hasUnsaved())throw Error('Guarda o descarta los cambios pendientes antes de continuar.');
    }
    find('#reloadTeam').onclick=()=>busy(async()=>{checkDraft();await reload();});
    find('#accountForm').onsubmit=e=>{
      e.preventDefault();const form=e.currentTarget;
      busy(async()=>{
        await call('accounts',Object.fromEntries(new FormData(form)));
        form.reset();win.InventoryFormGuard.forget(form);
        win.toast('Cuenta de operador creada.');await reload();
      });
    };
    find('#snapshotNow').onclick=()=>busy(async()=>{
      checkDraft();await call('snapshot',{});win.toast('Copia guardada.');await reload();
    });
    root.querySelectorAll('[data-revoke]').forEach(button=>button.onclick=()=>busy(async()=>{
      checkDraft();
      const account=info.accounts[button.dataset.revoke];
      if(!confirm('¿Retirar el acceso de '+account.name+'? Sus movimientos anteriores se conservarán.'))return;
      await call('revoke',{id:account.id});await reload();
    }));
    root.querySelectorAll('[data-download]').forEach(button=>button.onclick=()=>busy(async()=>{
      const copy=info.copies[button.dataset.download];
      const payload=await call('download',{path:copy.path});
      const url=URL.createObjectURL(new Blob([JSON.stringify(payload)],{type:'application/json'}));
      const a=doc.createElement('a');a.href=url;a.download=copy.path.split('/').pop().slice(0,-3);a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
    }));
    root.querySelectorAll('[data-restore]').forEach(button=>button.onclick=()=>busy(async()=>{
      checkDraft();
      const copy=info.copies[button.dataset.restore];
      const answer=prompt('Se reemplazará el inventario de todo el equipo por la copia del '+date(copy.date)+'. Primero se respaldará el estado actual. Escribe RESTAURAR para confirmar.');
      if(answer!=='RESTAURAR')return;
      await call('restore',{version:info.version,path:copy.path,confirm:answer});location.reload();
    }));
    if(info.canImport){
      const upload=async local=>{
        checkDraft();
        const input=local?JSON.parse(localStorage.getItem('inventario-hugo-demo-v2')):{
          products:win.DEMO_CATALOG.map(p=>({...p,stock:0})),empresas:[],layout:[],history:[]};
        if(!input)throw Error('Este navegador no tiene cambios guardados en la demo local.');
        const answer=prompt('Se compartirán '+input.products.length+' productos, '+input.layout.length+' almacenes y '+input.history.length+' movimientos. '+(local?'Verifica que las cantidades locales sean correctas. ':'El stock inicial será cero. ')+'Escribe IMPORTAR para continuar.');
        if(answer!=='IMPORTAR')return;
        await call('import',{version:info.version,confirm:answer,data:input});location.reload();
      };
      find('#zeroStock').onclick=()=>busy(()=>upload(false));
      find('#importLocal').onclick=()=>busy(()=>upload(true));
    }
  }catch(error){root.textContent=error.message;}
}

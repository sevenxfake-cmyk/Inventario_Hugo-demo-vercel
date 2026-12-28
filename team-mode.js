/* El modo de equipo nunca usa la API ficticia, ni siquiera si se pierde la conexión. */
window.teamMode=new URLSearchParams(parent.location.search).has('equipo');
if(window.teamMode){
  document.documentElement.classList.add('team-mode');
  const form=document.getElementById('loginForm');
  const user=document.getElementById('loginUser');
  user.value='';
  form.querySelector('.welcome-icon').outerHTML='<div class="team-brand"><img alt="" src="/assets/eureka.png" height="44">Eureka<b>Clean</b></div>';
  form.querySelector('.login-heading h2').textContent='Inventario de equipo';
  form.querySelector('.login-heading .eyebrow').remove();
  form.querySelector('.login-copy').textContent='Ingresa con tu cuenta personal para consultar el inventario compartido.';
  document.querySelector('.login-bottom-note').innerHTML='<a target="_top" href="/">Volver a la demo local</a>';
  const setup=document.createElement('div');
  setup.id='setupAccount';setup.hidden=true;
  setup.innerHTML='<label>Código de activación<input id="setupCode" type="password" autocomplete="off"></label><label>Tu nombre<input id="setupName" maxlength="70" autocomplete="name"></label>';
  form.querySelector('label').before(setup);
  const toggle=document.createElement('button');
  toggle.id='setupToggle';toggle.type='button';toggle.className='text-button';toggle.textContent='Activar por primera vez';
  form.append(toggle);
  toggle.onclick=()=>{
    setup.hidden=!setup.hidden;
    const first=!setup.hidden;
    for(const el of setup.querySelectorAll('input'))el.required=first;
    document.getElementById('loginError').classList.add('hidden');
    document.getElementById('loginPassword').autocomplete=first?'new-password':'current-password';
    form.querySelector('.login-heading h2').textContent=first?'Crear administrador':'Inventario de equipo';
    form.querySelector('.login-copy').textContent=first?'Usa el código EUREKA_ACTIVACION de Vercel y elige un usuario y una contraseña de al menos 12 caracteres.':'Ingresa con tu cuenta personal.';
    form.querySelector('[type=submit]').textContent=first?'Activar inventario':'Iniciar sesión';
    toggle.textContent=first?'Ya tengo una cuenta':'Activar por primera vez';
    if(first)document.getElementById('setupCode').focus();
    else{document.getElementById('setupCode').value='';user.focus();}
  };
  fetch('/api/team?path=/api/ready',{cache:'no-store'}).then(async response=>{
    const status=await response.json();
    if(!response.ok)throw Error(status.error);
    if(status.active)toggle.hidden=true;
  }).catch(()=>{form.querySelector('.login-copy').textContent='No hay conexión con el inventario de equipo. Inténtalo nuevamente.';});
  window.onTeamLogin=account=>{
    window.teamAccount=account;
    document.documentElement.classList.toggle('operator',account.role==='operator');
    if(!setup.hidden)toggle.click();
    toggle.hidden=true;
    document.querySelector('#sideRail .side-footer>div:nth-child(2)>span').textContent=account.roleLabel;
    const notice=document.getElementById('demoInfo');
    if(notice)notice.querySelector('small').textContent=account.role==='admin'?'Cuentas y respaldos':'Actualizar existencias';
  };
  window.teamRequest=(path,method,body,epoch)=>{
    if(path==='/api/login'&&!setup.hidden){
      path='/api/activate';
      body={...body,code:document.getElementById('setupCode').value.trim(),name:document.getElementById('setupName').value.trim()};
    }
    const headers={'X-Eureka-Client':'equipo'};
    if(epoch)headers['X-Eureka-Epoch']=epoch;
    if(body!==undefined)headers['Content-Type']='application/json';
    return fetch('/api/team?path='+encodeURIComponent(path),{method,credentials:'same-origin',cache:'no-store',headers,
      body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  };
}

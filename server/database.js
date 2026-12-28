'use strict';
const {DatabaseSync}=require('node:sqlite');
const {gzipSync,gunzipSync}=require('node:zlib');
const {randomUUID}=require('node:crypto');
const {put,get,list,BlobPreconditionFailedError}=require('@vercel/blob');

const dbPath='central/eureka-v1.sqlite.gz';
const prefix='copias/inventario-';
function fail(message,status=422){throw Object.assign(new Error(message),{status});}
async function read(path){
  const obj=await get(path,{access:'private',useCache:false});
  if(!obj)return null;
  if(!obj.blob.etag)fail('Almacenamiento sin control de versión. Operación cancelada.',503);
  return {etag:obj.blob.etag,bytes:Buffer.from(await new Response(obj.stream).arrayBuffer())};
}
const storage={
  read,
  async write(path,bytes,etag,backup=false){
    try{
      return await put(path,bytes,{access:'private',contentType:'application/gzip',addRandomSuffix:false,
        ...(etag?{allowOverwrite:true,ifMatch:etag}:{allowOverwrite:false}),...(backup?{ttlDays:30}:{})});
    }catch(error){
      if(error instanceof BlobPreconditionFailedError)fail('Otro equipo guardó un cambio antes. Actualiza los datos y vuelve a intentarlo.',409);
      throw error;
    }
  },
  async copies(){
    const result=await list({prefix,limit:1000});
    return result.blobs.map(b=>({path:b.pathname,date:b.uploadedAt,size:b.size}))
      .sort((a,b)=>new Date(b.date)-new Date(a.date));
  }
};
function checkSize(json){
  if(Buffer.byteLength(json)>3650000)fail('Inventario demasiado grande para esta versión. Descarga un respaldo y reduce las fotos antes de continuar.',413);
}
function createDatabase(store=storage){
  async function open(create=false){
    const current=await store.read(dbPath);
    if(!current&&!create)fail('El administrador aún no ha activado este inventario.',401);

    const sql=new DatabaseSync(':memory:');
    try{
      if(current)sql.deserialize(gunzipSync(current.bytes,{maxOutputLength:16000000}));
      else sql.exec('CREATE TABLE accounts(id TEXT PRIMARY KEY,username TEXT UNIQUE,name TEXT,password TEXT,admin INTEGER);'+
        'CREATE TABLE sessions(hash TEXT PRIMARY KEY,account TEXT REFERENCES accounts(id) ON DELETE CASCADE,expires INTEGER);'+
        'CREATE TABLE inventory(id INTEGER PRIMARY KEY CHECK (id=1),version INTEGER,data TEXT);'+
        'CREATE TABLE challenges(account TEXT PRIMARY KEY,items TEXT)');
      if(current&&create&&sql.prepare('SELECT id FROM accounts LIMIT 1').get())
        fail('El equipo ya fue activado. Inicia sesión.',409);
      function load(){
        const row=sql.prepare('SELECT data FROM inventory WHERE id=1').get();
        if(!row)fail('El inventario no está disponible.',503);
        return JSON.parse(row.data);
      }
      function save(data){
        const raw=JSON.stringify(data);checkSize(raw);
        sql.prepare('INSERT OR REPLACE INTO inventory VALUES(1,?,?)').run(data.version,raw);
      }
      async function commit(){
        const buffer=sql.serialize();
        if(buffer.length>15000000)fail('La base alcanzó el límite de esta versión.',413);
        // Un único cambio condicional publica la transacción completa. Nunca reintentar una salida a ciegas.
        await store.write(dbPath,gzipSync(buffer),current?.etag);
      }
      return {sql,load,save,commit,close:()=>sql.close()};
    }catch(error){sql.close();throw error;}
  }
  async function snapshot(data,reason){
    const date=new Date().toISOString();
    const path=prefix+date.replace(/[:.]/g,'-')+'-'+reason+'-'+randomUUID()+'.json.gz';
    // Solo el inventario. Las contraseñas y las sesiones nunca forman parte del respaldo.
    const bytes=gzipSync(JSON.stringify({schema:1,date,reason,data}));
    await store.write(path,bytes,null,true);
    return {path,date,size:bytes.length};
  }
  async function recover(path){
    if(typeof path!=='string'||!path.startsWith(prefix)||!/^copias\/inventario-[\w.-]+\.json\.gz$/.test(path))fail('Copia inválida.');
    const copy=await store.read(path);
    if(!copy)fail('La copia no está disponible.',404);
    const payload=JSON.parse(gunzipSync(copy.bytes,{maxOutputLength:4000000}));
    if(payload.schema!==1)fail('Versión de copia incompatible.');
    return payload;
  }
  async function provision(initial){
    // Instalación idempotente. Sin cuentas solo se admite la activación con el código del propietario.
    const fresh=!await store.read(dbPath);
    if(fresh){
      const blank=await open(true);
      try{blank.save(initial);await blank.commit();}finally{blank.close();}
    }
    const db=await open();
    try{
      const active=!!db.sql.prepare('SELECT id FROM accounts LIMIT 1').get();
      if(fresh&&!active)await snapshot(db.load(),'inicial');
      return active;
    }finally{db.close();}
  }
  return {open,snapshot,recover,provision,copies:()=>store.copies(),exists:async()=>!!await store.read(dbPath)};
}
module.exports={createDatabase,fail};

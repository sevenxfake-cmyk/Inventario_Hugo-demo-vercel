'use strict';
const {equal}=require('./team');
module.exports=(database,env)=>async function backup(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'||!env.CRON_SECRET||!equal(req.headers.authorization,'Bearer '+env.CRON_SECRET))
    return res.status(401).json({error:'Acceso reservado.'});
  let db;
  try{
    if(!await database.exists())return res.status(200).json({active:false});
    db=await database.open();
    const copy=await database.snapshot(db.load(),'diaria');
    res.status(200).json({date:copy.date});
  }catch(error){
    console.error('No se generó el respaldo',error.name,error.code);
    res.status(503).json({error:'No se generó el respaldo.'});
  }finally{db?.close();}
};

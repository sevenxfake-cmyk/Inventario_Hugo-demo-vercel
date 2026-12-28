const {createDatabase}=require('../server/database');
module.exports=require('../server/backup')(createDatabase(),process.env);

require('dotenv').config({quiet:true});
const http=require('http');
const mongoose=require('mongoose');
const {checkEnv}=require('./config/env');
const {connectWithRetry}=require('./config/db');
const {safeError}=require('./utils/log');
const createApp=require('./app');
const createSocketServer=require('./socket');
const scheduler=require('./services/scheduler');

const {fatal,warnings}=checkEnv();
warnings.forEach(warning=>console.warn(`WARNING: ${warning}`));
if (fatal.length) {
  console.error(`Cannot start, missing environment variables: ${fatal.join(', ')}`);
  process.exit(1);
}

const httpServer=http.createServer(createApp());
const io=createSocketServer(httpServer);
let jobs=null;
let stopping=false;

const shutdown=async(code)=>{
  if (stopping) return;
  stopping=true;
  setTimeout(()=>process.exit(code),20000).unref();
  try {
    //let messages that are being sent finish; everything else is stored in MongoDB
    await jobs?.stop();
    await io.close();
    await mongoose.disconnect();
  } catch (error) {
    console.error(`Shutdown problem: ${safeError(error)}`);
  }
  process.exit(code);
};
process.on('SIGTERM',()=>shutdown(0));
process.on('SIGINT',()=>shutdown(0));
process.on('unhandledRejection',error=>console.error(`Unhandled rejection: ${safeError(error)}`));
process.on('uncaughtException',error=>{
  console.error(`Uncaught exception, restarting: ${safeError(error)}`);
  shutdown(1);
});

//start listening first: the host sees an open port and /health explains any database problem
const port=process.env.PORT||5000;
httpServer.on('error',error=>{
  console.error(`Server could not start: ${safeError(error)}`);
  process.exit(1);
});
httpServer.listen(port,()=>console.log(`Server running on port ${port}`));

const start=async()=>{
  if (!await connectWithRetry(process.env.MONGO_URI,{shouldStop:()=>stopping})) return;
  //the "one active SOS / one open journey per user" rules depend on these indexes
  for (const model of Object.values(mongoose.models)) {
    await model.init().catch(error=>console.error(`Index setup for ${model.modelName} failed: ${safeError(error)}`));
  }
  if (!stopping) jobs=scheduler.start();
};
start();

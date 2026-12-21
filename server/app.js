const express=require('express');
const cors=require('cors');
const helmet=require('helmet');
const {allowedOrigins,trustProxy}=require('./config/env');
const db=require('./config/db');
const scheduler=require('./services/scheduler');
const createRateLimits=require('./middleware/rateLimits');
const {notFound,errorHandler}=require('./middleware/errorHandler');
const ApiError=require('./utils/ApiError');

const createApp=()=>{
  const app=express();
  app.set('trust proxy',trustProxy());

  app.use(helmet());
  app.use(cors({
    origin:allowedOrigins(),
    methods:['GET','POST','PUT','DELETE'],
    allowedHeaders:['Content-Type','Authorization'],
    maxAge:600
  }));
  app.use(express.json({limit:'20kb'}));

  app.get('/',(req,res)=>res.send('SafeHer server is running'));

  //liveness: the process is up. Always 200, so a database outage does not cause restart loops.
  app.get('/health',(req,res)=>res.json({
    status:db.isReady()?'ok':'degraded',
    database:db.state(),
    uptimeSeconds:Math.round(process.uptime())
  }));
  //readiness: the app can do its job, including the SafeJourney scheduler
  app.get('/health/ready',(req,res)=>{
    const {lastRunAt,lastError}=scheduler.getStatus();
    const schedulerOk=Boolean(lastRunAt)&&!lastError&&Date.now()-lastRunAt<90*1000;
    const {TWILIO_ACCOUNT_SID,TWILIO_AUTH_TOKEN,TWILIO_PHONE_NUMBER}=process.env;
    const ready=db.isReady()&&schedulerOk;
    res.status(ready?200:503).json({
      status:ready?'ready':'not ready',
      database:db.state(),
      scheduler:schedulerOk?'ok':'not running',
      sms:TWILIO_ACCOUNT_SID&&TWILIO_AUTH_TOKEN&&TWILIO_PHONE_NUMBER?'configured':'missing'
    });
  });

  //answer immediately during a database outage, so the phone can show its fallback
  app.use('/api',(req,res,next)=>next(db.isReady()?undefined
    :new ApiError(503,'SERVICE_UNAVAILABLE','Service temporarily unavailable. In an emergency call 112.')));

  const limits=createRateLimits();
  app.use('/api/auth',require('./routes/authRoutes')(limits));
  app.use('/api/contacts',require('./routes/contactRoutes')(limits));
  app.use('/api/sos',require('./routes/sosRoutes')(limits));
  app.use('/api/danger',require('./routes/dangerRoutes')(limits));
  app.use('/api/journey',require('./routes/journeyRoutes')(limits));
  app.use('/api/fakecall',require('./routes/fakeCallRoutes')(limits));
  app.use('/api/settings',require('./routes/settingsRoutes')(limits));
  app.use('/api/chat',require('./routes/chatRoutes')(limits));

  app.use(notFound);
  app.use(errorHandler);
  return app;
};

module.exports=createApp;

const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,integer}=require('../middleware/validate');
const {initiateFakeCall}=require('../controllers/fakeCallController');

const call=z.object({
  callerName:z.string('Caller name must be text').trim().max(60,'Caller name is too long').default('Mom').transform(v=>v||'Mom'),
  delaySeconds:integer('Delay',1,3600).default(5)
});

module.exports=(limits)=>{
  const router=express.Router();
  router.post('/initiate',protect,limits.general,validate(call),initiateFakeCall);
  return router;
};

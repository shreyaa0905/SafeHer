const express=require('express');
const protect=require('../middleware/authMiddleware');
const {validate,secretBody}=require('../middleware/validate');
const {triggerSOS,cancelSOS,imSafe,getSOSStatus,getSOSHistory}=require('../controllers/sosController');

module.exports=(limits)=>{
  const router=express.Router();
  router.use(protect);
  router.post('/trigger',limits.sos,triggerSOS);
  router.post('/cancel',validate(secretBody),cancelSOS);
  router.post('/imsafe',validate(secretBody),imSafe);
  router.get('/status',getSOSStatus);
  router.get('/history',limits.general,getSOSHistory);
  return router;
};

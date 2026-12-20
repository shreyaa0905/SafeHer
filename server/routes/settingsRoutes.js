const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,pin}=require('../middleware/validate');
const {getSettings,updateAlertNearby,updateSafetyPin}=require('../controllers/settingsController');

const password=z.string({error:'Password is required'}).min(1,'Password is required').max(200,'Incorrect password');

module.exports=(limits)=>{
  const router=express.Router();
  router.use(protect,limits.general);
  router.get('/',getSettings);
  router.put('/alertnearby',validate(z.object({alertNearby:z.boolean('alertNearby must be true or false')})),updateAlertNearby);
  router.put('/pin',validate(z.object({pin,password})),updateSafetyPin);
  return router;
};

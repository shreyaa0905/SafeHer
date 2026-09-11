const express=require('express');
const router=express.Router();
const protect=require('../middleware/authMiddleware');
const {
  triggerSOS,
  cancelSOS,
  imSafe,
  getSOSStatus
}=require('../controllers/sosController');

router.post('/trigger',protect,triggerSOS);
router.post('/cancel',protect,cancelSOS);
router.post('/imsafe',protect,imSafe);
router.get('/status',protect,getSOSStatus);

module.exports=router;
const express=require('express');
const router=express.Router();
const protect=require('../middleware/authMiddleware');
const {getSettings,updateAlertNearby}=require('../controllers/settingsController');

router.get('/',protect,getSettings);
router.put('/alertnearby',protect,updateAlertNearby);

module.exports=router;
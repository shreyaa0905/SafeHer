const express=require('express');
const router=express.Router();
const protect=require('../middleware/authMiddleware');
const {chat,getSafetyTips,findNearestHelp}=require('../controllers/chatController');

router.post('/message',protect,chat);
router.get('/tips',protect,getSafetyTips);
router.post('/findhelp',protect,findNearestHelp);

module.exports=router;
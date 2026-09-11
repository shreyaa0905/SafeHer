const express=require('express');
const router=express.Router();
const protect=require('../middleware/authMiddleware');
const {initiateFakeCall}=require('../controllers/fakeCallController');

router.post('/initiate',protect,initiateFakeCall);

module.exports=router;
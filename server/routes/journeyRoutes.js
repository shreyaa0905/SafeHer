const express=require('express');
const router=express.Router();
const protect=require('../middleware/authMiddleware');
const {
  startJourney,
  arrivedSafely,
  getJourneyStatus,
  cancelJourney
}=require('../controllers/journeyController');

router.post('/start',protect,startJourney);
router.post('/arrived',protect,arrivedSafely);
router.get('/status',protect,getJourneyStatus);
router.post('/cancel',protect,cancelJourney);

module.exports=router;
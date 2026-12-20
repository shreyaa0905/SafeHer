const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,text,integer,pin,secretBody}=require('../middleware/validate');
const {startJourney,arrivedSafely,getJourneyStatus,cancelJourney}=require('../controllers/journeyController');

const journey=z.object({
  destination:text('Destination',100),
  //accepts 30 or "30", always gives the controller a number
  etaMinutes:integer('ETA in minutes',1,1440),
  safePin:pin
});

module.exports=(limits)=>{
  const router=express.Router();
  router.use(protect);
  router.post('/start',limits.journeys,validate(journey),startJourney);
  router.post('/arrived',validate(secretBody),arrivedSafely);
  router.get('/status',limits.general,getJourneyStatus);
  router.post('/cancel',validate(secretBody),cancelJourney);
  return router;
};

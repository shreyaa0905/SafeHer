const journeys=require('../services/journeyService');

const publicJourney=(journey)=>({
  active:true,
  status:journey.status,
  destination:journey.destination,
  eta:journey.eta,
  escalateAt:journey.escalateAt,
  startedAt:journey.startedAt
  //never send the PIN hash to the frontend
});

const startJourney=async(req,res)=>{
  const journey=await journeys.start(req.userId,req.valid.body);
  res.status(200).json({
    message:'Safe journey started',
    journey:{...publicJourney(journey),etaMinutes:journey.etaMinutes,gracePeriodMinutes:journeys.GRACE_MINUTES}
  });
};

const arrivedSafely=async(req,res)=>{
  const result=await journeys.finish(req.userId,req.valid.body.secret,'arrived');
  const all=result.contactsNotified===result.contactsTotal;
  res.status(200).json({
    message:all?'Arrival confirmed! Contacts notified.'
      :`Arrival confirmed. ${result.contactsNotified} of ${result.contactsTotal} contacts could be notified.`,
    ...result
  });
};

const cancelJourney=async(req,res)=>{
  const result=await journeys.finish(req.userId,req.valid.body.secret,'cancelled');
  res.status(200).json({message:'Journey cancelled',...result});
};

const getJourneyStatus=async(req,res)=>{
  const journey=await journeys.getOpen(req.userId);
  res.status(200).json({
    journey:journey?publicJourney(journey):{active:false,destination:'',eta:null,startedAt:null}
  });
};

module.exports={startJourney,arrivedSafely,getJourneyStatus,cancelJourney};

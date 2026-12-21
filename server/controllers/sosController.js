const sos=require('../services/sosService');
const {parseCoords}=require('../utils/location');

//trigger sos. Bad or missing coordinates never block an emergency.
const triggerSOS=async(req,res)=>{
  const {incident,repeated,saved}=await sos.triggerSOS(req.userId,parseCoords(req.body));
  const summary=sos.describe(incident);
  const body={sos:summary,repeated,saved};

  if (!summary.active) {
    return res.status(409).json({...body,code:'NO_ACTIVE_SOS',message:'This SOS was just ended. Press SOS again if you still need help.'});
  }
  if (summary.contactsTotal===0) {
    return res.status(422).json({...body,code:'NO_TRUSTED_CONTACTS',message:'You have no trusted contacts, so nobody was messaged. Call 112 now.'});
  }
  if (summary.contactsAlerted===0) {
    return res.status(502).json({...body,code:'ALERT_FAILED',message:'None of your contacts could be messaged. Call 112 now.'});
  }
  const partial=summary.contactsAlerted<summary.contactsTotal;
  res.status(200).json({
    ...body,
    code:partial?'PARTIALLY_SENT':'SENT',
    message:`Alert sent to ${summary.contactsAlerted} of ${summary.contactsTotal} contacts.${partial?' If you are in danger, call 112.':''}`
  });
};

const end=(status,message)=>async(req,res)=>{
  const result=await sos.endSOS(req.userId,req.valid.body.secret,status);
  const reached=result.contactsTotal===0
    ?'No contacts needed to be told.'
    :`Update sent to ${result.contactsNotified} of ${result.contactsTotal} contacts.`;
  res.status(200).json({message:`${message} ${reached}`,sos:{active:false},...result});
};

const cancelSOS=end('cancelled','SOS cancelled.');
const imSafe=end('safe',"You're marked as safe.");

const getSOSStatus=async(req,res)=>{
  const status=await sos.getStatus(req.userId);
  res.status(200).json({
    sosActive:status.active,
    sosTriggeredAt:status.triggeredAt||null,
    location:status.location||null,
    sos:status
  });
};

const getSOSHistory=async(req,res)=>res.json({incidents:await sos.getHistory(req.userId)});

module.exports={triggerSOS,cancelSOS,imSafe,getSOSStatus,getSOSHistory};

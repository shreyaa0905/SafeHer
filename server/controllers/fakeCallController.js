//The call itself runs on the phone, so it works offline. This endpoint is kept for API compatibility.
const initiateFakeCall=(req,res)=>{
  const {callerName,delaySeconds}=req.valid.body;
  res.status(200).json({message:'Fake call initiated',fakeCall:{callerName,delaySeconds,triggeredAt:new Date()}});
};

module.exports={initiateFakeCall};

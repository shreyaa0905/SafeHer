//Initiate fake call
const initiateFakeCall=async (req,res)=>{
  try {
    const {callerName,delaySeconds}=req.body;

    // In the frontend this will trigger a fake incoming call UI
    // after the specified delay
    res.status(200).json({
      message:'Fake call initiated',
      fakeCall:{
        callerName:callerName||'Mom',
        delaySeconds:delaySeconds|| 5,
        triggeredAt:new Date()
      }
    });

  } catch (error){
    res.status(500).json({message:'Server error',error:error.message});
  }
};

module.exports={initiateFakeCall};
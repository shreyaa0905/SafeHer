const User=require('../models/User');
const {sendSOSAlert,sendSafeAlert }=require('../config/smsService');
const bcrypt=require('bcryptjs');

//Start safe journey
const startJourney=async (req,res)=>{
  try {
    const {destination,etaMinutes,safePin }=req.body;

    if (!safePin||safePin.length!==4) {
      return res.status(400).json({message:'Please provide a 4 digit PIN'});
    }

    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message:'User not found'});
    }

    //Hash the PIN before saving
    const salt=await bcrypt.genSalt(10);
    const hashedPin=await bcrypt.hash(safePin,salt);

    const eta=new Date(Date.now()+etaMinutes*60*1000);

    user.safeJourney={
      active:true,
      destination,
      eta,
      startedAt:new Date(),
      safePin:hashedPin
    };

    await user.save();

    //Schedule auto sos after eta if user doesn't confirm 
    //Timer 1:at ETA,remind user to confirm arrival
setTimeout(async ()=>{
  const freshUser=await User.findById(req.userId);

  if (freshUser.safeJourney.active) {
    console.log(`⏰ Reminding ${freshUser.name} to confirm arrival...`);
    //Better:use Twilio to send a custom reminder SMS
    const twilio=require('twilio')(
      process.env.TWILIO_ACCOUNT_SID,
      process.env.TWILIO_AUTH_TOKEN
    );

    await twilio.messages.create({
      body:`⏰ SafeHer: You should have reached ${freshUser.safeJourney.destination} by now! Open the app and enter your PIN to confirm you're safe. You have 5 minutes before your contacts are alerted!`,
      from:process.env.TWILIO_PHONE_NUMBER,
      to:freshUser.phone
    });
  }
},etaMinutes*60*1000);

//Timer 2:at ETA +5 mins,send SOS if still active
setTimeout(async ()=>{
  const freshUser=await User.findById(req.userId);

  if (freshUser.safeJourney.active) {
    console.log(`🚨 ${freshUser.name} hasn't confirmed! Sending SOS...`);

    const alertPromises=freshUser.trustedContacts.map(contact=>
      sendSOSAlert(
        contact.phone,
        freshUser.name,
        freshUser.location?.latitude||0,
        freshUser.location?.longitude||0
      )
    );
    await Promise.all(alertPromises);
  }
}, (etaMinutes+5)*60*1000);

    res.status(200).json({
      message:'Safe journey started',
      journey:{
        destination,
        eta,
        startedAt:user.safeJourney.startedAt,
        etaMinutes,
        gracePeriodMinutes:5
      }
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

//Arrived safely requires PIN verification
const arrivedSafely=async (req,res)=>{
  try {
    const {pin}=req.body;

    if (!pin){
      return res.status(400).json({message:'PIN is required'});
    }

    const user=await User.findById(req.userId);
    if (!user){
      return res.status(404).json({message:'User not found'});
    }

    if (!user.safeJourney.active) {
      return res.status(400).json({message:'No active journey found'});
    }

    //Verify PIN
    const isPinCorrect=await bcrypt.compare(pin,user.safeJourney.safePin);
    if (!isPinCorrect) {
      return res.status(401).json({message:'Incorrect PIN'});
    }

    //PIN correct:mark as arrived
    user.safeJourney={
      active:false,
      destination:'',
      eta:null,
      startedAt:null,
      safePin:null
    };

    await user.save();

    //Notify contacts she arrived safely
    const smsPromises=user.trustedContacts.map(contact=>
      sendSafeAlert(contact.phone,user.name)
    );
    await Promise.all(smsPromises);

    res.status(200).json({
      message: 'Arrived safely confirmed! Contacts notified.'
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

//Get journey status
const getJourneyStatus=async (req,res)=>{
  try {
    const user=await User.findById(req.userId);
    if (!user){
      return res.status(404).json({message:'User not found'});
    }

    res.status(200).json({
      journey: {
        active:user.safeJourney.active,
        destination:user.safeJourney.destination,
        eta:user.safeJourney.eta,
        startedAt:user.safeJourney.startedAt
        //never send PIN back to frontend
      }
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

//Cancel journey
const cancelJourney=async (req,res)=>{
  try {
    const user=await User.findById(req.userId);
    if (!user){
      return res.status(404).json({message:'User not found'});
    }

    user.safeJourney={
      active:false,
      destination:'',
      eta:null,
      startedAt:null,
      safePin:null
    };

    await user.save();

    res.status(200).json({
      message:'Journey cancelled'
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

module.exports={startJourney,arrivedSafely,getJourneyStatus,cancelJourney};
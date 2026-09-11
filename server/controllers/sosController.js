const User=require('../models/User');
const {sendSOSAlert,sendSafeAlert}=require('../config/smsService');
const getDistanceKm=require('../utils/distance');
//trigger sos
const triggerSOS=async (req,res)=>{
  try {
    const {latitude,longitude}=req.body;

    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    user.sosActive=true;
    user.sosTriggeredAt=new Date();
    user.location={latitude,longitude };
    await user.save();

    //send sms to all trusted contacts
    const smsPromises=user.trustedContacts.map(contact => 
      sendSOSAlert(
        contact.phone,
        user.name,
        latitude,
        longitude
      )
    );
    await Promise.all(smsPromises);

    const io=req.app.get('io');

//find nearby users within 5km and alert them
if(user.alertNearby){
  const allUsers=await User.find({_id:{$ne:req.userId }});

const nearbyUsers=allUsers.filter(u=>{
  if (!u.location?.latitude||!u.location?.longitude)return false;
  const distance=getDistanceKm(
    latitude,longitude,
    u.location.latitude,
    u.location.longitude
  );
  return distance<=5;
});

nearbyUsers.forEach(nearbyUser=>{
  io.to(nearbyUser._id.toString()).emit('sos:nearby',{
    message:'Someone nearby needs help!',
    location:{latitude,longitude},
    distance:getDistanceKm(
      latitude,longitude,
      nearbyUser.location.latitude,
      nearbyUser.location.longitude
    ).toFixed(2)+' km away'
  });
});

console.log(`Alerted ${nearbyUsers.length} nearby users`);
}

//emit confirmation to SOS user
io.to(req.userId).emit('sos:confirmed',{
  message:'SOS is active',
  location:user.location
});

    res.status(200).json({
      message:'SOS triggered successfully',
      sos:{
        active:user.sosActive,
        triggeredAt:user.sosTriggeredAt,
        location:user.location,
        contactsAlerted:user.trustedContacts.length
      }
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

//cancel sos
const cancelSOS=async (req,res)=>{
  try {
    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message:'User not found'});
    }

    user.sosActive=false;
    user.sosTriggeredAt=null;
    user.location={latitude:null,longitude:null};
    await user.save();

    const io=req.app.get('io');
    io.to(req.userId).emit('sos:cancelled',{
      message:'SOS cancelled'
    });

    res.status(200).json({
      message:'SOS cancelled',
      sos:{active:false}
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

//I'm safe
const imSafe=async (req,res)=>{
  try {
    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message:'User not found'});
    }

    const contactIds=user.trustedContacts.map(c=>c._id.toString());

    //send safe SMS to all trusted contacts
    const smsPromises=user.trustedContacts.map(contact=>
      sendSafeAlert(contact.phone,user.name)
    );
    await Promise.all(smsPromises);

    user.sosActive=false;
    user.sosTriggeredAt=null;
    user.location={latitude:null,longitude:null };
    await user.save();

    //notify contacts via socket
    const io=req.app.get('io');
    contactIds.forEach(contactId=>{
      io.to(contactId).emit('sos:ended', {
        message:`${user.name} is now safe`,
        userId:req.userId
      });
    });

    res.status(200).json({
      message:"You're marked as safe. Contacts have been notified.",
      sos:{active:false }
    });

  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

//get sos status
const getSOSStatus=async (req,res)=>{
  try {
    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message:'User not found'});
    }

    res.status(200).json({
      sosActive:user.sosActive,
      sosTriggeredAt:user.sosTriggeredAt,
      location:user.location
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

module.exports={triggerSOS,cancelSOS,imSafe,getSOSStatus};
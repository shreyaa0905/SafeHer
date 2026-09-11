const twilio=require('twilio');

const client = twilio(
  process.env.TWILIO_ACCOUNT_SID,
  process.env.TWILIO_AUTH_TOKEN
);

const sendSOSAlert=async(toPhone,userName,latitude,longitude)=>{
  try {
    const locationLink=`https://www.google.com/maps?q=${latitude},${longitude}`;

    const message = await client.messages.create({
        body: `🚨 EMERGENCY ALERT! ${userName} has triggered an SOS. Her live location: ${locationLink} Please check on her immediately!`,
      from: process.env.TWILIO_PHONE_NUMBER,
      to: toPhone
    });
    console.log(`SMS sent to ${toPhone}: ${message.sid}`);
    return {success:true,sid:message.sid};

  } catch (error) {
    console.error(`Failed to send SMS to ${toPhone}:`,error.message);
    return {success: false,error: error.message};
  }
};
const sendSafeAlert=async (toPhone,userName)=>{
  try {
    const message=await client.messages.create({
      body:`✅ ${userName} has marked herself as SAFE. You can stop worrying!`,
      from:process.env.TWILIO_PHONE_NUMBER,
      to:toPhone
    });

    console.log(`Safe SMS sent to ${toPhone}: ${message.sid}`);
    return {success:true, sid:message.sid};

  } catch (error) {
    console.error(`Failed to send safe SMS to ${toPhone}:`,error.message);
    return {success:false, error:error.message };
  }
};

module.exports={sendSOSAlert,sendSafeAlert};
      
const twilio=require('twilio');
const {normalizePhone}=require('../utils/phone');
const {maskPhone}=require('../utils/log');

let client=null;

//created on first use, so missing credentials disable SMS instead of crashing the server
const getClient=()=>{
  const {TWILIO_ACCOUNT_SID,TWILIO_AUTH_TOKEN,TWILIO_PHONE_NUMBER}=process.env;
  if (!TWILIO_ACCOUNT_SID||!TWILIO_AUTH_TOKEN||!TWILIO_PHONE_NUMBER) return null;
  if (!client) client=twilio(TWILIO_ACCOUNT_SID,TWILIO_AUTH_TOKEN,{timeout:10000});
  return client;
};

//only failures where Twilio definitely did not accept the message are worth an instant retry
const isRejectedTemporarily=(error)=>error?.status===429||error?.status===503;

//never throws. success means Twilio accepted the message, not that it was delivered.
const sendSms=async(toPhone,body)=>{
  const to=normalizePhone(toPhone);
  if (!to) return {success:false,error:'INVALID_PHONE',retryable:false};
  try {
    const twilioClient=getClient();
    if (!twilioClient) return {success:false,error:'SMS_NOT_CONFIGURED',retryable:false};
    const payload={body,from:process.env.TWILIO_PHONE_NUMBER,to};
    let message;
    try {
      message=await twilioClient.messages.create(payload);
    } catch (error) {
      if (!isRejectedTemporarily(error)) throw error;
      await new Promise(resolve=>setTimeout(resolve,500));
      message=await twilioClient.messages.create(payload);
    }
    return {success:true,sid:message.sid};
  } catch (error) {
    const code=String(error?.code||error?.status||'SEND_FAILED');
    console.error(`SMS to ${maskPhone(to)} failed: ${code}`);
    //4xx means the request itself is wrong (bad number, unverified number...)
    const permanent=error?.status>=400&&error?.status<500&&error?.status!==429;
    return {success:false,error:code,retryable:!permanent};
  }
};

//asks Twilio what happened to an accepted message. null means not known (yet).
const getDeliveryStatus=async(sid)=>{
  try {
    const message=await getClient()?.messages(sid).fetch();
    if (['delivered','read'].includes(message?.status)) return {delivered:true};
    if (['undelivered','failed','canceled'].includes(message?.status)) {
      return {delivered:false,error:String(message.errorCode||message.status)};
    }
  } catch (error) {
    console.error(`SMS delivery check failed: ${error?.code||error?.status||'UNKNOWN'}`);
  }
  return null;
};

const formatTime=(date)=>new Date(date).toLocaleString('en-IN',{
  timeZone:'Asia/Kolkata',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'
})+' IST';

const describeLocation=(location)=>{
  if (!location) return 'Location unavailable, please call them.';
  const link=`https://www.google.com/maps?q=${location.latitude},${location.longitude}`;
  return location.source==='device'
    ?`Location: ${link}`
    :`Last known location (${formatTime(location.recordedAt)}): ${link}`;
};

//older accounts may have names saved before name validation existed
const cleanName=(name)=>String(name||'A SafeHer user').replace(/[\p{Cc}<>{}\\/:@]/gu,' ').trim().slice(0,60)||'A SafeHer user';

const sendSOSAlert=(toPhone,userName,location)=>sendSms(toPhone,
  `🚨 EMERGENCY ALERT! ${cleanName(userName)} has triggered an SOS. ${describeLocation(location)} Please check on them immediately!`);

const sendJourneyAlert=(toPhone,userName,location,{destination,expectedAt})=>sendSms(toPhone,
  `🚨 SAFEHER ALERT! ${cleanName(userName)} has not confirmed arriving at ${cleanName(destination)}, expected by ${formatTime(expectedAt)}. ${describeLocation(location)} Please check on them immediately!`);

const sendSafeAlert=(toPhone,userName)=>sendSms(toPhone,
  `✅ ${cleanName(userName)} has confirmed they are SAFE.`);

const sendCancelledAlert=(toPhone,userName)=>sendSms(toPhone,
  `SafeHer: ${cleanName(userName)} has cancelled their emergency alert and confirmed it with their PIN or password.`);

const sendJourneyReminder=(toPhone,destination)=>sendSms(toPhone,
  `⏰ SafeHer: You should have reached ${cleanName(destination)} by now. Open the app and enter your PIN to confirm you're safe. Your contacts will be alerted in about 5 minutes.`);

const sendResetCode=(toPhone,code)=>sendSms(toPhone,
  `SafeHer: your password reset code is ${code}. It expires in 10 minutes. Never share it with anyone.`);

module.exports={sendSOSAlert,sendJourneyAlert,sendSafeAlert,sendCancelledAlert,sendJourneyReminder,sendResetCode,getDeliveryStatus};

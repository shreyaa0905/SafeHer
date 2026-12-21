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

// Every text is plain GSM-7 (no emoji) and at most 120 characters for a 20-character
// name and destination, so it fits one SMS even with Twilio's 38-character trial prefix.
// One emoji would switch a message to UCS-2 (70 characters a segment), and the trial
// account rejects long multi-part messages (Twilio error 30044).
const MAX_LENGTH=120;

const round=(value)=>Number(Number(value).toFixed(5));
const mapLink=({latitude,longitude})=>`https://maps.google.com/?q=${round(latitude)},${round(longitude)}`;

// The last known location is at most 24 hours old: its age reads unambiguously
const age=(date)=>{
  const minutes=Math.max(0,Math.round((Date.now()-new Date(date).getTime())/60000));
  return minutes<60?`${minutes}m`:`${Math.round(minutes/60)}h`;
};

const describeLocation=(location)=>{
  if (!location) return 'Location unknown.';
  return location.source==='device'
    ?`Location: ${mapLink(location)}`
    :`Seen ${age(location.recordedAt)} ago ${mapLink(location)}`;
};

//older accounts may have names saved before name validation existed
const cleanName=(name)=>String(name||'A SafeHer user').replace(/[\p{Cc}<>{}\\/:@]/gu,' ').trim().slice(0,60)||'A SafeHer user';

//a destination ending in a full stop would otherwise read "Home.."
const place=(destination)=>cleanName(destination).replace(/[.\s]+$/,'')||'their destination';

const messages={
  sos:(userName,location)=>{
    const text=`SafeHer SOS: ${cleanName(userName)} needs help. ${describeLocation(location)}`;
    // the longest coordinates with a last known location only leave room for the short ending
    return text.length+15<=MAX_LENGTH?`${text} Call them now.`:`${text} Call them.`;
  },
  journey:(userName,location,{destination})=>`SafeHer: ${cleanName(userName)} late to ${place(destination)}. ${describeLocation(location)}`,
  safe:(userName)=>`SafeHer: ${cleanName(userName)} has confirmed they are safe.`,
  cancelled:(userName)=>`SafeHer: ${cleanName(userName)} cancelled their SOS alert, confirmed with their PIN or password.`,
  reminder:(destination)=>`SafeHer: You should have reached ${place(destination)}. Confirm in the app or contacts get alerted in 5 min.`,
  resetCode:(code)=>`SafeHer: your password reset code is ${code}. It expires in 10 minutes. Never share it.`
};

const sendSOSAlert=(toPhone,userName,location)=>sendSms(toPhone,messages.sos(userName,location));
const sendJourneyAlert=(toPhone,userName,location,journey)=>sendSms(toPhone,messages.journey(userName,location,journey));
const sendSafeAlert=(toPhone,userName)=>sendSms(toPhone,messages.safe(userName));
const sendCancelledAlert=(toPhone,userName)=>sendSms(toPhone,messages.cancelled(userName));
const sendJourneyReminder=(toPhone,destination)=>sendSms(toPhone,messages.reminder(destination));
const sendResetCode=(toPhone,code)=>sendSms(toPhone,messages.resetCode(code));

module.exports={messages,MAX_LENGTH,sendSOSAlert,sendJourneyAlert,sendSafeAlert,sendCancelledAlert,sendJourneyReminder,sendResetCode,getDeliveryStatus};

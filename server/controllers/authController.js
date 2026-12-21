const crypto=require('crypto');
const bcrypt=require('bcryptjs');
const User=require('../models/User');
const ApiError=require('../utils/ApiError');
const {signToken}=require('../utils/token');
const {safeError}=require('../utils/log');
const {sendResetCode}=require('../config/smsService');
const realtime=require('../services/realtime');

const RESET_MINUTES=10;
const RESET_ATTEMPTS=5;
const RESET_COOLDOWN_MS=60*1000;
//compared when the email is unknown, so both cases take the same time
const DUMMY_HASH=bcrypt.hashSync(crypto.randomBytes(16).toString('hex'),10);

const publicUser=(user)=>({id:user._id,name:user.name,email:user.email,phone:user.phone});

//register
const register=async(req,res)=>{
  const {name,email,password,phone}=req.valid.body;
  const taken=new ApiError(409,'ACCOUNT_EXISTS','User already exists');
  if (await User.exists({email})) throw taken;
  let user;
  try {
    user=await User.create({name,email,phone,password:await bcrypt.hash(password,10)});
  } catch (error) {
    //two registrations at the same moment: the unique index decides
    if (error.code===11000) throw taken;
    throw error;
  }
  res.status(201).json({message:'User registered successfully',token:signToken(user),user:publicUser(user)});
};

//login
const login=async(req,res)=>{
  const {email,password}=req.valid.body;
  const user=await User.findOne({email}).select('+password');
  const isMatch=await bcrypt.compare(password,user?.password||DUMMY_HASH);
  if (!user||!isMatch) throw new ApiError(401,'INVALID_CREDENTIALS','Invalid credentials');
  res.json({message:'Login successful',token:signToken(user),user:publicUser(user)});
};

//The old reset returned its token to whoever asked, which allowed account takeover.
//The replacement sends a code by SMS and stays off until it is enabled on purpose.
const resetEnabled=()=>process.env.PASSWORD_RESET_SMS_ENABLED==='true';
const requireReset=()=>{
  if (!resetEnabled()) {
    throw new ApiError(503,'RESET_DISABLED','Password reset is temporarily unavailable. Please contact support.');
  }
};
const hashCode=(userId,code)=>crypto.createHmac('sha256',process.env.JWT_SECRET).update(`reset:${userId}:${code}`).digest('hex');

const startReset=async(email)=>{
  const user=await User.findOne({email}).select('phone');
  if (!user) return;
  const code=String(crypto.randomInt(0,1e8)).padStart(8,'0');
  const expires=Date.now()+RESET_MINUTES*60*1000;
  //one SMS per minute per account, whichever addresses the requests come from
  const updated=await User.updateOne(
    {_id:user._id,resetCodeExpires:{$not:{$gt:new Date(expires-RESET_COOLDOWN_MS)}}},
    {$set:{resetCodeHash:hashCode(user._id,code),resetCodeExpires:new Date(expires),resetCodeAttempts:0}}
  );
  if (!updated.modifiedCount) return;
  await sendResetCode(user.phone,code);
};

const forgotPassword=async(req,res)=>{
  requireReset();
  //not awaited: the answer and its timing are the same whether or not the account exists
  startReset(req.valid.body.email).catch(error=>console.error(`Password reset failed: ${safeError(error)}`));
  res.status(202).json({message:'If an account exists for this email, a reset code was sent to its phone number.'});
};

const resetPassword=async(req,res)=>{
  requireReset();
  const {email,code,newPassword}=req.valid.body;
  const invalid=new ApiError(400,'INVALID_RESET_CODE','Invalid or expired reset code');
  //count the attempt first, so parallel guesses cannot pass the limit
  const user=await User.findOneAndUpdate(
    {email,resetCodeExpires:{$gt:new Date()},resetCodeAttempts:{$lt:RESET_ATTEMPTS}},
    {$inc:{resetCodeAttempts:1}},
    {returnDocument:'after'}
  ).select('+resetCodeHash');
  if (!user?.resetCodeHash) throw invalid;
  const expected=Buffer.from(user.resetCodeHash,'hex');
  const actual=Buffer.from(hashCode(user._id,code),'hex');
  if (expected.length!==actual.length||!crypto.timingSafeEqual(expected,actual)) throw invalid;

  const password=await bcrypt.hash(newPassword,10);
  //the hash in the filter makes the code usable only once
  const updated=await User.updateOne({_id:user._id,resetCodeHash:user.resetCodeHash},{
    $set:{password,resetCodeHash:null,resetCodeExpires:null,resetCodeAttempts:0},
    $inc:{tokenVersion:1}
  });
  if (!updated.modifiedCount) throw invalid;
  realtime.disconnectUser(user._id);
  res.json({message:'Password reset successful. Please sign in again.'});
};

const updateLocation=async(req,res)=>{
  const {latitude,longitude}=req.valid.body;
  await User.updateOne({_id:req.userId},{$set:{location:{latitude,longitude},locationUpdatedAt:new Date()}});
  res.json({message:'Location updated'});
};

module.exports={register,login,forgotPassword,resetPassword,updateLocation};

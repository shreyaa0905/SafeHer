const bcrypt=require('bcryptjs');
const User=require('../models/User');
const ApiError=require('../utils/ApiError');
const {verifySecret}=require('../services/secretService');

//GET user settings
const getSettings=async(req,res)=>{
  const user=await User.findById(req.userId).select('name email phone alertNearby +safetyPinHash').lean();
  if (!user) throw new ApiError(404,'USER_NOT_FOUND','User not found');
  res.status(200).json({
    settings:{
      alertNearby:Boolean(user.alertNearby),
      name:user.name,
      email:user.email,
      phone:user.phone,
      hasSafetyPin:Boolean(user.safetyPinHash)
    }
  });
};

//UPDATE alert nearby settings
const updateAlertNearby=async(req,res)=>{
  const {alertNearby}=req.valid.body;
  await User.updateOne({_id:req.userId},{$set:{alertNearby}});
  res.status(200).json({message:`Nearby alert ${alertNearby?'enabled':'disabled'} successfully`,alertNearby});
};

//set or change the safety PIN. Needs the password, so someone holding the phone cannot replace it.
const updateSafetyPin=async(req,res)=>{
  const {pin,password}=req.valid.body;
  await verifySecret(req.userId,password,[],{passwordOnly:true});
  await User.updateOne({_id:req.userId},{$set:{safetyPinHash:await bcrypt.hash(pin,10)}});
  res.status(200).json({message:'Safety PIN saved',hasSafetyPin:true});
};

module.exports={getSettings,updateAlertNearby,updateSafetyPin};

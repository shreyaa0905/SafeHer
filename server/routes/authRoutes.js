const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,personName,email,phone,newPassword,withCoords}=require('../middleware/validate');
const {register,login,forgotPassword,resetPassword,updateLocation}=require('../controllers/authController');

const currentPassword=z.string({error:'Password is required'}).min(1,'Password is required').max(200,'Invalid credentials');
const code=z.string({error:'Reset code is required'}).trim().regex(/^\d{8}$/,'Enter the 8 digit reset code');

module.exports=(limits)=>{
  const router=express.Router();
  router.post('/register',limits.register,validate(z.object({name:personName,email,password:newPassword,phone})),register);
  router.post('/login',limits.login,validate(z.object({email,password:currentPassword})),login);
  router.post('/forgot-password',limits.reset,validate(z.object({email})),forgotPassword);
  router.post('/reset-password',limits.reset,validate(z.object({email,code,newPassword})),resetPassword);
  router.put('/location',protect,limits.general,validate(withCoords({})),updateLocation);
  return router;
};

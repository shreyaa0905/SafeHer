const User=require('../models/User');
const bcrypt =require('bcryptjs');
const jwt=require('jsonwebtoken');

//register
const register=async(req,res)=>{
    try{
        const {name,email,password,phone}=req.body;
        //check is user already exists
        const existingUser=await User.findOne({email});
        if(existingUser){
            return res.status(400).json({message:'User already exists'});
        }
        const salt=await bcrypt.genSalt(10);
        const hashedPassword=await bcrypt.hash(password,salt);

        //create new user
        const user=new User({
            name,
            email,
            password:hashedPassword,
            phone
        });
        await user.save()

        //create jwt token
        const token=jwt.sign(
            {userId:user._id},
            process.env.JWT_SECRET,
            {expiresIn:'7d'}
        );

        res.status(201).json({
            message:'User registered successfully',
            token,
            user:{
                id:user._id,
                name:user.name,
                email:user.email,
                phone:user.phone
            }
        });
    }catch(error){
        res.status(500).json({message:'Server error',error: error.message})
    }
};

//login
const login=async(req,res)=>{
    try{
        const {email,password}=req.body;
        const user=await User.findOne({email});
        if(!user){
            return res.status(400).json({message:'Invalid credentials'});
        }

        //check password
    const isMatch=await bcrypt.compare(password,user.password);
    if (!isMatch) {
      return res.status(400).json({message:'Invalid credentials'});
    }
     //create jwt token
    const token=jwt.sign(
      {userId:user._id},
      process.env.JWT_SECRET,
      {expiresIn: '7d'}
    );
    res.json({
      message:'Login successful',
      token,
      user:{
        id:user._id,
        name:user.name,
        email:user.email,
        phone:user.phone
      }
    });
    
  } catch(error) {
    res.status(500).json({ message:'Server error',error:error.message});
  }
}
const crypto = require('crypto');

// FORGOT PASSWORD — sends reset token
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ message: 'No account with that email found' });
    }

    // Generate reset token
    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetPasswordToken = resetToken;
    user.resetPasswordExpires = Date.now() + 3600000; // 1 hour
    await user.save();

    // For now just return token — in production send via email
    res.status(200).json({
      message: 'Reset token generated',
      resetToken,
      note: 'In production this would be sent via email'
    });

  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

// RESET PASSWORD — uses token
const resetPassword = async (req, res) => {
  try {
    const { resetToken, newPassword } = req.body;

    const user = await User.findOne({
      resetPasswordToken: resetToken,
      resetPasswordExpires: { $gt: Date.now() }
    });

    if (!user) {
      return res.status(400).json({ message: 'Invalid or expired reset token' });
    }

    const salt = await bcrypt.genSalt(10);
    user.password = await bcrypt.hash(newPassword, salt);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save();

    res.status(200).json({ message: 'Password reset successful' });

  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};
module.exports={register,login, forgotPassword, resetPassword};
const User=require('../models/User');

//GET user settings
const getSettings=async (req,res)=>{
  try {
    const user=await User.findById(req.userId).select('-password');
    if (!user) {
      return res.status(404).json({message:'User not found' });
    }

    res.status(200).json({
      settings:{
        alertNearby:user.alertNearby,
        name:user.name,
        email:user.email,
        phone:user.phone
      }
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message });
  }
};

//UPDATE alert nearby settings
const updateAlertNearby=async(req,res)=>{
  try {
    const{alertNearby}=req.body;

    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message:'User not found'});
    }

    user.alertNearby=alertNearby;
    await user.save();

    res.status(200).json({
      message:`Nearby alert ${alertNearby?'enabled':'disabled'} successfully`,
      alertNearby:user.alertNearby
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

module.exports ={getSettings,updateAlertNearby};
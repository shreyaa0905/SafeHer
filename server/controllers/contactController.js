const User=require('../models/User');
//add contact
const addContact=async (req,res) => {
  try {
    const {name,phone}=req.body;

    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message:'User not found'});
    }

    user.trustedContacts.push({name,phone});
    await user.save();

    res.status(201).json({
      message:'Contact added successfully',
      contacts:user.trustedContacts
    });

  } catch (error) {
    res.status(500).json({message:'Server error', error: error.message});
  }
};

//get all trusted contacts
const getContacts=async (req,res)=>{
  try {
    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message:'User not found'});
    }

    res.json({contacts:user.trustedContacts});

  } catch (error) {
    res.status(500).json({message:'Server error',error: error.message});
  }
};

//delete a trusted contact
const deleteContact = async (req, res) => {
  try {
    const user=await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({message: 'User not found'});
    }

    user.trustedContacts=user.trustedContacts.filter(
      contact=>contact._id.toString() !==req.params.id
    );

    await user.save();

    res.json({
      message:'Contact deleted successfully',
      contacts:user.trustedContacts
    });

  } catch (error) {
    res.status(500).json({message: 'Server error', error: error.message});
  }
};

module.exports={addContact,getContacts,deleteContact};
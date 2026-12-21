const User=require('../models/User');
const Incident=require('../models/Incident');
const Journey=require('../models/Journey');
const ApiError=require('../utils/ApiError');

const MAX_CONTACTS=10;

//add contact. The limit and the duplicate check are part of the query, so they hold under parallel requests.
const addContact=async(req,res)=>{
  const {name,phone}=req.valid.body;
  const user=await User.findOneAndUpdate(
    {_id:req.userId,'trustedContacts.phone':{$ne:phone},[`trustedContacts.${MAX_CONTACTS-1}`]:{$exists:false}},
    {$push:{trustedContacts:{name,phone}}},
    {returnDocument:'after',runValidators:true}
  ).select('trustedContacts').lean();
  if (!user) {
    const current=await User.findById(req.userId).select('trustedContacts').lean();
    if (current?.trustedContacts.some(c=>c.phone===phone)) {
      throw new ApiError(409,'CONTACT_EXISTS','This phone number is already a trusted contact');
    }
    throw new ApiError(409,'CONTACT_LIMIT',`You can have at most ${MAX_CONTACTS} trusted contacts`);
  }
  res.status(201).json({message:'Contact added successfully',contacts:user.trustedContacts});
};

const getContacts=async(req,res)=>{
  const user=await User.findById(req.userId).select('trustedContacts').lean();
  res.json({contacts:user?.trustedContacts||[]});
};

//delete a trusted contact. Not during an emergency: someone holding the phone could silence the alert.
const deleteContact=async(req,res)=>{
  const [journey,incident]=await Promise.all([
    Journey.exists({user:req.userId,open:true}),
    Incident.exists({user:req.userId,status:'active'})
  ]);
  if (journey||incident) {
    throw new ApiError(409,'CONTACTS_LOCKED','Contacts cannot be removed while a journey or SOS is active');
  }
  const user=await User.findOneAndUpdate(
    {_id:req.userId,'trustedContacts._id':req.valid.params.id},
    {$pull:{trustedContacts:{_id:req.valid.params.id}}},
    {returnDocument:'after'}
  ).select('trustedContacts').lean();
  if (!user) throw new ApiError(404,'CONTACT_NOT_FOUND','Contact not found');
  res.json({message:'Contact deleted successfully',contacts:user.trustedContacts});
};

module.exports={addContact,getContacts,deleteContact};

const mongoose=require('mongoose');

const userSchema=new mongoose.Schema({
     name: {
    type: String,
    required: true,
    trim: true
  },
  email:{
    type: String,
    required:true,
    unique: true,
    lowercase:true,
  },
  password:{
    type:String,
    required:true,
  },
  phone:{
    type:String,
    required:true
  },
  trustedContacts:[
    {
    name:{type:String,required:true},
    phone:{type:String,required:true},
    }
  ],
  alertNearby:{
  type:Boolean,
  default:false
},
  location:{
    latitude:{type:Number, default:null},
    longitude:{type:Number,default:null}
  },
  soActive:{
    type:Boolean,
    default:false
  },
  sosTriggeredAt:{
    type:Date,
    default:null
  },
  safeJourney:{
  active:{type:Boolean,default:false},
  destination:{type:String,default:''},
  eta:{type:Date,default:null},
  startedAt:{type:Date,default:null},
   safePin: { type: String, default: null }
},
resetPasswordToken: {
  type: String,
  default: null
},
resetPasswordExpires: {
  type: Date,
  default: null
},
  createdAt:{
    type:Date,
    default:Date.now
  }
});
module.exports=mongoose.model('User',userSchema);
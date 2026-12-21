const mongoose=require('mongoose');

// SOS and journey state used to live here. They now have their own collections
// (Incident, Journey); old fields left on stored users are simply ignored.
const userSchema=new mongoose.Schema({
  name:{type:String,required:true,trim:true},
  email:{type:String,required:true,unique:true,lowercase:true,trim:true},
  password:{type:String,required:true,select:false},
  phone:{type:String,required:true},
  trustedContacts:[
    {
      name:{type:String,required:true},
      phone:{type:String,required:true}
    }
  ],
  alertNearby:{type:Boolean,default:false},
  location:{
    latitude:{type:Number,default:null},
    longitude:{type:Number,default:null}
  },
  locationUpdatedAt:{type:Date,default:null},

  //optional PIN that confirms "I'm safe" and cancellations
  safetyPinHash:{type:String,default:null,select:false},
  //shared counter for PIN and password checks inside the app
  secretFailures:{type:Number,default:0,select:false},
  secretLockedUntil:{type:Date,default:null,select:false},

  //increased to sign out every existing session
  tokenVersion:{type:Number,default:0},

  //password reset by SMS code (only a hash is stored)
  resetCodeHash:{type:String,default:null,select:false},
  resetCodeExpires:{type:Date,default:null,select:false},
  resetCodeAttempts:{type:Number,default:0,select:false},

  createdAt:{type:Date,default:Date.now}
});

//nearby search (see boundingBoxFilter)
userSchema.index({'location.latitude':1,'location.longitude':1});

module.exports=mongoose.model('User',userSchema);

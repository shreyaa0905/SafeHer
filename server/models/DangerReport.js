const mongoose=require('mongoose');

const dangerReportSchema=new mongoose.Schema({
  reportedBy:{
    type:mongoose.Schema.Types.ObjectId,
    ref:'User',
    required:true
  },
  category:{
    type:String,
    enum:['harassment','poor lighting','isolated area','theft','other'],
    required:true
  },
  description:{
    type:String,
    required:true
  },
  location:{
    latitude:{type:Number,required:true},
    longitude:{type: Number,required:true},
    address:{type:String,default:''}
  },
  upvotes:{
    type:Number,
    default:0
  },
  createdAt:{
    type:Date,
    default:Date.now
  }
});

module.exports=mongoose.model('DangerReport',dangerReportSchema);
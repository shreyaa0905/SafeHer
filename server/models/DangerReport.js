const mongoose=require('mongoose');

const CATEGORIES=['harassment','poor lighting','isolated area','theft','other'];
const FLAG_LIMIT=3;

const dangerReportSchema=new mongoose.Schema({
  reportedBy:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true},
  category:{type:String,enum:CATEGORIES,required:true},
  description:{type:String,required:true,trim:true,maxlength:500},
  location:{
    latitude:{type:Number,required:true,min:-90,max:90},
    longitude:{type:Number,required:true,min:-180,max:180},
    address:{type:String,default:'',maxlength:200}
  },
  upvotes:{type:Number,default:0},
  //who voted, so each person counts once. Never sent to clients.
  upvotedBy:[{type:mongoose.Schema.Types.ObjectId,ref:'User'}],
  createdAt:{type:Date,default:Date.now},
  //rule-based checks and user flags. Missing on older reports, which count as visible.
  moderation:{
    type:new mongoose.Schema({
      status:{type:String,enum:['visible','hidden'],default:'visible'},
      //personal data or links found in the text (the author confirmed to post anyway)
      contentFlags:[{type:String,enum:['phone','email','link']}],
      //users who flagged the report; hidden at FLAG_LIMIT. Never sent to clients.
      flaggedBy:[{type:mongoose.Schema.Types.ObjectId,ref:'User'}],
      hiddenAt:Date
    },{_id:false}),
    default:undefined
  },
  //AI category suggestion, kept apart from what the user entered (REPORT_AI_ENABLED)
  ai:{
    type:new mongoose.Schema({
      suggestedCategory:{type:String,enum:CATEGORIES},
      acceptedByUser:Boolean,
      suggestedAt:Date
    },{_id:false}),
    default:undefined
  }
});

dangerReportSchema.index({createdAt:-1,_id:-1});
dangerReportSchema.index({category:1,createdAt:-1});
dangerReportSchema.index({'location.latitude':1,'location.longitude':1});
dangerReportSchema.index({'moderation.status':1,createdAt:-1});

module.exports=mongoose.model('DangerReport',dangerReportSchema);
module.exports.CATEGORIES=CATEGORIES;
module.exports.FLAG_LIMIT=FLAG_LIMIT;

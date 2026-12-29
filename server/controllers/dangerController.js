const mongoose=require('mongoose');
const DangerReport=require('../models/DangerReport');
const getDistanceKm=require('../utils/distance');
const {boundingBoxFilter}=require('../utils/location');
const ApiError=require('../utils/ApiError');
const {detectSensitive,redact,isDuplicate,DUPLICATE}=require('../services/reportChecks');
const reportAi=require('../services/reportIntelligence');

const {FLAG_LIMIT}=DangerReport;
const NEARBY_KM=5;
const AREA_LIMIT=300;
//reports hidden by user flags are left out everywhere (older reports have no moderation field)
const VISIBLE={'moderation.status':{$ne:'hidden'}};

//reports are anonymous: never send who wrote, upvoted or flagged them.
//Other people see the text with phone numbers, emails and links hidden.
const publicReport=(report,userId)=>{
  const isMine=String(report.reportedBy)===userId;
  const hide=!isMine&&(report.moderation?.contentFlags||[]).length>0;
  return {
    _id:report._id,
    category:report.category,
    description:hide?redact(report.description):report.description,
    location:hide?{...report.location,address:redact(report.location.address||'')}:report.location,
    upvotes:report.upvotes,
    createdAt:report.createdAt,
    isMine,
    hasUpvoted:(report.upvotedBy||[]).some(id=>String(id)===userId),
    hasFlagged:(report.moderation?.flaggedBy||[]).some(id=>String(id)===userId),
    ...(hide?{detailsHidden:true}:{})
  };
};

const findDuplicate=async(report)=>{
  const since=new Date(Date.now()-DUPLICATE.days*24*60*60*1000);
  const candidates=await DangerReport.find({
    ...boundingBoxFilter(report,DUPLICATE.meters/1000),
    ...VISIBLE,category:report.category,createdAt:{$gte:since}
  }).sort({createdAt:-1}).limit(100).lean();
  return candidates.find(c=>isDuplicate(c,report));
};

const createReport=async(req,res)=>{
  const {category,description,latitude,longitude,address,confirmPersonalData,aiSuggestion}=req.valid.body;

  //phone numbers, emails and links: the author is asked first, then may post anyway
  const contentFlags=detectSensitive(description,address);
  if (contentFlags.length&&!confirmPersonalData) {
    throw new ApiError(422,'PERSONAL_DATA',
      'Your report seems to contain a phone number, email address or link. Reports are public, so please remove personal details.',
      {found:contentFlags});
  }

  const duplicate=await findDuplicate({category,description,latitude,longitude});
  if (duplicate) {
    throw new ApiError(409,'DUPLICATE_REPORT','A similar report already exists here. You can agree with it instead.',
      {existing:publicReport(duplicate,req.userId)});
  }

  const report=await DangerReport.create({
    reportedBy:req.userId,category,description,location:{latitude,longitude,address},
    ...(contentFlags.length?{moderation:{status:'visible',contentFlags}}:{}),
    ai:reportAi.verifySuggestion(req.userId,description,category,aiSuggestion)
  });
  res.status(201).json({message:'Danger report submitted successfully',report:publicReport(report,req.userId)});
};

const sendPage=async(req,res,filter)=>{
  const {page,limit}=req.valid.query;
  const query={...filter,...VISIBLE};
  const [reports,total]=await Promise.all([
    DangerReport.find(query).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),
    DangerReport.countDocuments(query)
  ]);
  res.json({
    reports:reports.map(r=>publicReport(r,req.userId)),
    pagination:{page,limit,total,hasMore:page*limit<total}
  });
};

const getAllReports=(req,res)=>sendPage(req,res,{});
const getReportsByCategory=(req,res)=>sendPage(req,res,{category:req.valid.params.category});

//reports within 5km, closest first
const getNearbyReports=async(req,res)=>{
  const {latitude,longitude}=req.valid.query;
  const candidates=await DangerReport.find({...boundingBoxFilter({latitude,longitude},NEARBY_KM),...VISIBLE})
    .sort({createdAt:-1}).limit(500).lean();
  const reports=candidates
    .map(r=>({...publicReport(r,req.userId),distanceKm:getDistanceKm(latitude,longitude,r.location.latitude,r.location.longitude)}))
    .filter(r=>r.distanceKm<=NEARBY_KM)
    .sort((a,b)=>a.distanceKm-b.distanceKm)
    .slice(0,200)
    .map(r=>({...r,distanceKm:Number(r.distanceKm.toFixed(2))}));
  res.json({reports});
};

//the newest reports inside the visible map rectangle. When the rectangle crosses the
//180° meridian (minLng > maxLng) it is two ranges of longitude.
const getAreaReports=async(req,res)=>{
  const {minLat,maxLat,minLng,maxLng}=req.valid.query;
  const longitude=minLng<=maxLng
    ?{'location.longitude':{$gte:minLng,$lte:maxLng}}
    :{$or:[{'location.longitude':{$gte:minLng}},{'location.longitude':{$lte:maxLng}}]};
  const reports=await DangerReport.find({'location.latitude':{$gte:minLat,$lte:maxLat},...longitude,...VISIBLE})
    .sort({createdAt:-1,_id:-1}).limit(AREA_LIMIT).lean();
  res.json({reports:reports.map(r=>publicReport(r,req.userId)),limited:reports.length===AREA_LIMIT});
};

//one vote per user: the check and the increase are a single atomic update
const upvoteReport=async(req,res)=>{
  const {id}=req.valid.params;
  const report=await DangerReport.findOneAndUpdate(
    {_id:id,upvotedBy:{$ne:req.userId},...VISIBLE},
    {$addToSet:{upvotedBy:req.userId},$inc:{upvotes:1}},
    {returnDocument:'after'}
  ).lean();
  if (!report) {
    if (!await DangerReport.exists({_id:id,...VISIBLE})) throw new ApiError(404,'REPORT_NOT_FOUND','Report not found');
    throw new ApiError(409,'ALREADY_UPVOTED','You have already agreed with this report');
  }
  res.json({message:'Report upvoted',upvotes:report.upvotes});
};

//one flag per user, never on your own report. Adding the flag and hiding the report
//at FLAG_LIMIT distinct users is one atomic update, so parallel flags cannot miss it.
const flagReport=async(req,res)=>{
  const {id}=req.valid.params;
  const userId=new mongoose.Types.ObjectId(req.userId);
  const flaggedBy={$ifNull:['$moderation.flaggedBy',[]]};
  const report=await DangerReport.collection.findOneAndUpdate(
    {_id:new mongoose.Types.ObjectId(id),reportedBy:{$ne:userId},'moderation.flaggedBy':{$ne:userId},...VISIBLE},
    [
      {$set:{'moderation.flaggedBy':{$concatArrays:[flaggedBy,[userId]]}}},
      {$set:{
        'moderation.contentFlags':{$ifNull:['$moderation.contentFlags',[]]},
        'moderation.status':{$cond:[{$gte:[{$size:'$moderation.flaggedBy'},FLAG_LIMIT]},'hidden','visible']},
        'moderation.hiddenAt':{$cond:[{$gte:[{$size:'$moderation.flaggedBy'},FLAG_LIMIT]},'$$NOW','$moderation.hiddenAt']}
      }}
    ],
    {returnDocument:'after'}
  );
  if (!report) {
    const existing=await DangerReport.findOne({_id:id,...VISIBLE}).select('reportedBy moderation.flaggedBy').lean();
    if (!existing) throw new ApiError(404,'REPORT_NOT_FOUND','Report not found');
    if (String(existing.reportedBy)===req.userId) throw new ApiError(400,'OWN_REPORT','You cannot flag your own report. You can delete it instead.');
    throw new ApiError(409,'ALREADY_FLAGGED','You have already flagged this report');
  }
  const hidden=report.moderation.status==='hidden';
  res.json({message:hidden?'Thank you. This report is now hidden.':'Thank you. The report has been flagged.',hidden});
};

//delete a report (only by the person who created it)
const deleteReport=async(req,res)=>{
  const {id}=req.valid.params;
  const {deletedCount}=await DangerReport.deleteOne({_id:id,reportedBy:req.userId});
  if (!deletedCount) {
    if (!await DangerReport.exists({_id:id})) throw new ApiError(404,'REPORT_NOT_FOUND','Report not found');
    throw new ApiError(403,'FORBIDDEN','Not authorized to delete this report');
  }
  res.json({message:'Report deleted successfully'});
};

//which optional features the map should show
const getFeatures=(req,res)=>res.json({aiSuggestions:reportAi.enabled()});

//AI category suggestion for text the user is writing. Nothing is stored here.
const analyzeReport=async(req,res)=>{
  if (!reportAi.enabled()) throw new ApiError(404,'NOT_AVAILABLE','Category suggestions are not available');
  const suggestion=await reportAi.suggestCategory(req.userId,req.valid.body.description);
  if (!suggestion) throw new ApiError(502,'NO_SUGGESTION','No suggestion this time. Please choose a category yourself.');
  res.json({suggestion,label:'AI suggestion: check it before you use it'});
};

module.exports={
  createReport,getAllReports,getReportsByCategory,getNearbyReports,getAreaReports,
  upvoteReport,flagReport,deleteReport,getFeatures,analyzeReport
};

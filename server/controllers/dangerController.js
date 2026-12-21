const DangerReport=require('../models/DangerReport');
const getDistanceKm=require('../utils/distance');
const {boundingBoxFilter}=require('../utils/location');
const ApiError=require('../utils/ApiError');

const NEARBY_KM=5;

//reports are anonymous: never send who wrote or upvoted them
const publicReport=(report,userId)=>({
  _id:report._id,
  category:report.category,
  description:report.description,
  location:report.location,
  upvotes:report.upvotes,
  createdAt:report.createdAt,
  isMine:String(report.reportedBy)===userId,
  hasUpvoted:(report.upvotedBy||[]).some(id=>String(id)===userId)
});

const createReport=async(req,res)=>{
  const {category,description,latitude,longitude,address}=req.valid.body;
  const report=await DangerReport.create({
    reportedBy:req.userId,category,description,location:{latitude,longitude,address}
  });
  res.status(201).json({message:'Danger report submitted successfully',report:publicReport(report,req.userId)});
};

const sendPage=async(req,res,filter)=>{
  const {page,limit}=req.valid.query;
  const [reports,total]=await Promise.all([
    DangerReport.find(filter).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit).lean(),
    DangerReport.countDocuments(filter)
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
  const candidates=await DangerReport.find(boundingBoxFilter({latitude,longitude},NEARBY_KM))
    .sort({createdAt:-1}).limit(500).lean();
  const reports=candidates
    .map(r=>({...publicReport(r,req.userId),distanceKm:getDistanceKm(latitude,longitude,r.location.latitude,r.location.longitude)}))
    .filter(r=>r.distanceKm<=NEARBY_KM)
    .sort((a,b)=>a.distanceKm-b.distanceKm)
    .slice(0,200)
    .map(r=>({...r,distanceKm:Number(r.distanceKm.toFixed(2))}));
  res.json({reports});
};

//one vote per user: the check and the increase are a single atomic update
const upvoteReport=async(req,res)=>{
  const {id}=req.valid.params;
  const report=await DangerReport.findOneAndUpdate(
    {_id:id,upvotedBy:{$ne:req.userId}},
    {$addToSet:{upvotedBy:req.userId},$inc:{upvotes:1}},
    {returnDocument:'after'}
  ).lean();
  if (!report) {
    if (!await DangerReport.exists({_id:id})) throw new ApiError(404,'REPORT_NOT_FOUND','Report not found');
    throw new ApiError(409,'ALREADY_UPVOTED','You have already agreed with this report');
  }
  res.json({message:'Report upvoted',upvotes:report.upvotes});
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

module.exports={createReport,getAllReports,getReportsByCategory,getNearbyReports,upvoteReport,deleteReport};

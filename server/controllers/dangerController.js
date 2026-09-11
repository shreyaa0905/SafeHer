const DangerReport=require('../models/DangerReport');
const getDistanceKm=require('../utils/distance');
//create a danger report
const createReport=async (req, res) => {
  try {
    const {category,description,latitude,longitude,address} = req.body;

    const report=new DangerReport({
      reportedBy:req.userId,
      category,
      description,
      location:{latitude,longitude,address }
    });

    await report.save();

    res.status(201).json({
      message:'Danger report submitted successfully',
      report
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message });
  }
};

//get all danger reports
const getAllReports = async (req, res) => {
  try {
    const reports = await DangerReport.find()
      .populate('reportedBy', 'name')
      .sort({ createdAt: -1 });

    res.json({ reports });

  } catch (error) {
    res.status(500).json({ message: 'Server error', error: error.message });
  }
};

//get reports by category
const getReportsByCategory=async (req, res)=>{
  try {
    const{ category}=req.params;

    const reports=await DangerReport.find({category})
      .populate('reportedBy','name')
      .sort({createdAt:-1});

    res.json({reports});

  } catch (error) {
    res.status(500).json({message:'Server error',error: error.message});
  }
};

//get nearby danger reports within 5km
const getNearbyReports=async (req, res)=>{
  try {
    const{latitude,longitude}=req.query;

    const lat=parseFloat(latitude);
    const lng=parseFloat(longitude);

    //get all reports and filter by distance
    const allReports=await DangerReport.find()
      .populate('reportedBy','name');

    const nearbyReports=allReports.filter(report=>{
      const distance=getDistanceKm(
        lat,lng,
        report.location.latitude,
        report.location.longitude
      );
      return distance<=5;
    });

    res.json({reports:nearbyReports});

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};

//upvote a report
const upvoteReport=async (req,res)=>{
  try {
    const report=await DangerReport.findById(req.params.id);
    if (!report) {
      return res.status(404).json({message:'Report not found'});
    }

    report.upvotes+=1;
    await report.save();

    res.json({
      message:'Report upvoted',
      upvotes:report.upvotes
    });

  } catch (error) {
    res.status(500).json({message:'Server error',error: error.message});
  }
};

//delete a report (only by the person who created it)
const deleteReport=async (req,res)=>{
  try {
    const report=await DangerReport.findById(req.params.id);
    if (!report) {
      return res.status(404).json({message:'Report not found'});
    }

    if (report.reportedBy.toString()!==req.userId) {
      return res.status(403).json({message:'Not authorized to delete this report'});
    }

    await report.deleteOne();

    res.json({message:'Report deleted successfully'});

  } catch (error) {
    res.status(500).json({message:'Server error',error:error.message});
  }
};


module.exports = {
  createReport,
  getAllReports,
  getReportsByCategory,
  getNearbyReports,
  upvoteReport,
  deleteReport
};
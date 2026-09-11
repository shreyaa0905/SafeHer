const express=require('express');
const router=express.Router();
const protect=require('../middleware/authMiddleware');
const {
  createReport,
  getAllReports,
  getReportsByCategory,
  getNearbyReports,
  upvoteReport,
  deleteReport
}=require('../controllers/dangerController');

router.post('/report',protect,createReport);
router.get('/all',protect,getAllReports);
router.get('/category/:category',protect,getReportsByCategory);
router.get('/nearby',protect,getNearbyReports);
router.put('/upvote/:id',protect,upvoteReport);
router.delete('/:id',protect,deleteReport);

module.exports=router;
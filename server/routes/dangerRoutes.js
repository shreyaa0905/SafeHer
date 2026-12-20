const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,text,integer,withCoords,idParam}=require('../middleware/validate');
const {CATEGORIES}=require('../models/DangerReport');
const {
  createReport,getAllReports,getReportsByCategory,getNearbyReports,upvoteReport,deleteReport
}=require('../controllers/dangerController');

const category=z.enum(CATEGORIES,{error:'Choose a valid category'});
const report=withCoords({
  category,
  description:text('Description',500),
  address:z.string('Address must be text').trim().max(200,'Address must be at most 200 characters').default('')
});
const page=validate(z.object({
  page:integer('Page',1,10000).default(1),
  limit:integer('Limit',1,200).default(50)
}),'query');

module.exports=(limits)=>{
  const router=express.Router();
  router.use(protect);
  router.post('/report',limits.reports,validate(report),createReport);
  router.use(limits.general);
  router.get('/all',page,getAllReports);
  router.get('/category/:category',validate(z.object({category}),'params'),page,getReportsByCategory);
  router.get('/nearby',validate(withCoords({}),'query'),getNearbyReports);
  router.put('/upvote/:id',idParam,upvoteReport);
  router.delete('/:id',idParam,deleteReport);
  return router;
};
